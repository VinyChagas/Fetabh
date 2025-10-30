import 'dotenv/config';
import { Builder } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import fs from 'fs';
import path from 'path';
import { preencherFethab } from './fethab.mjs';
import { preencherImafir } from './imafir.mjs';
import { lerPlanilha } from './importplanilhas.mjs';
import { baixarDAM, verificarDownloadDisponivel } from './download.mjs';

import readline from 'readline';
import { By, until } from 'selenium-webdriver';


async function perguntarDatas() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  function perguntar(texto) {
    return new Promise(resolve => rl.question(texto, resolve));
  }

  const periodo = await perguntar('Informe a data de referência (ex: 08/2025): ');
  const vencimento = await perguntar('Informe a data de vencimento (ex: 15/08/2025): ');
  rl.close();
  return { periodo, vencimento };
}


// --- CLI parsing ---
const args = process.argv.slice(2);
function getArg(flag, fallback = undefined) {
  const idx = args.findIndex(a => a === flag);
  if (idx !== -1 && args[idx + 1]) return args[idx + 1];
  return fallback;
}
const file = getArg('--file', './Retenções Produtores Rurais 08-2025.xlsx');
const periodo = getArg('--periodo', process.env.PER || '');
const vencimento = getArg('--vencimento', process.env.VENC || '');
const limit = Number(getArg('--limit', 0));
const dryRun = args.includes('--dry');

const INSCRICAO_ESTADUAL = process.env.IE || '13.813.589-4';
const headless = ['1', 'true', 'yes', 'on'].includes(String(process.env.HEADLESS).toLowerCase());
const URL_BASE = 'https://www.sefaz.mt.gov.br/arrecadacao/darlivre/menudarnovo';

// --- Logging helpers ---
function logExec({ nf, tipo, status, mensagem, url }) {
  const logDir = path.resolve('./logs');
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, `${new Date().toISOString().slice(0,10).replace(/-/g,'')}_execucao.log`);
  const line = `[${new Date().toISOString()}] NF:${nf} TIPO:${tipo} STATUS:${status} MSG:${mensagem}${url ? ' URL:' + url : ''}\n`;
  fs.appendFileSync(logFile, line, 'utf-8');
  console.log(line.trim());
}

function saveHtml(nf, tipo, html) {
  const htmlDir = path.resolve('./logs/html');
  if (!fs.existsSync(htmlDir)) fs.mkdirSync(htmlDir, { recursive: true });
  fs.writeFileSync(path.join(htmlDir, `nf_${nf}_${tipo}.html`), html, 'utf-8');
}

// --- Selenium driver ---
async function createDriver() {
  const options = new chrome.Options();
  if (headless) options.addArguments('--headless=new');
  options.addArguments('--disable-gpu', '--no-sandbox', '--disable-dev-shm-usage', '--window-size=1366,900');
  
  // Configurações para download automático
  const damDir = path.resolve('./Dam');
  if (!fs.existsSync(damDir)) {
    fs.mkdirSync(damDir, { recursive: true });
  }
  
  const prefs = {
    'download.default_directory': damDir,
    'download.prompt_for_download': false,
    'download.directory_upgrade': true,
    'safebrowsing.enabled': true,
    'safebrowsing.disable_download_protection': true
  };
  
  if (typeof options.setUserPreferences === 'function') {
    options.setUserPreferences(prefs);
  }
  
  if (process.env.CHROME_BINARY && typeof options.setChromeBinaryPath === 'function') {
    options.setChromeBinaryPath(process.env.CHROME_BINARY);
  }
  return await new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

// Tempo de espera para gerar o DAM
function esperarSegundos(segundos) {
  return new Promise(resolve => setTimeout(resolve, segundos * 1000));
}

// --- Função para limpar dados anteriores ---
function limparDadosAnteriores() {
  const outputDir = path.resolve('./output');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  
  const dataFile = path.join(outputDir, 'data.json');
  const ignoradosFile = path.join(outputDir, 'ignorados.json');
  
  // Limpa ou cria arquivos vazios
  fs.writeFileSync(dataFile, '[]', 'utf-8');
  fs.writeFileSync(ignoradosFile, '[]', 'utf-8');
  
  console.log('[INFO] Dados anteriores limpos (data.json e ignorados.json)');
}



// --- Emissão de DUN ---
async function emitirDun(driver, nota, tipo, periodo, vencimento, tempoEspera = 5) {
  let status = 'SUCCESS', mensagem = '', url = '';
  try {
    const dados = {
      inscricaoEstadual: INSCRICAO_ESTADUAL,
      periodoReferencia: periodo,
      tributo: tipo === 'FETHAB' ? nota.fethab.codigo : nota.imafir.codigo,
      dataVencimento: vencimento,
      qtd: nota.peso_ton.toFixed(2).replace('.', ','), // pt-BR format
      informacaoPrevista: tipo === 'FETHAB' ? nota.fethab.observacao : nota.imafir.observacao
    };

    console.log(`[DEBUG] Dados para ${tipo}:`, dados);
    
    if (tipo === 'FETHAB') {
      await preencherFethab(driver, dados, tempoEspera);
    } else {
      await preencherImafir(driver, dados, tempoEspera);
    }
    
    url = await driver.getCurrentUrl();
    const html = await driver.getPageSource();
    
    // Verifica se houve erro do servidor
    if (html.includes('Erro Inesperado') || html.includes('NullPointerException') || 
        html.includes('java.lang.NullPointerException') || url.includes('erro')) {
      status = 'SERVER_ERROR';
      mensagem = 'Erro do servidor SEFAZ-MT (NullPointerException)';
      console.log(`[ERROR] ${tipo} - Erro do servidor detectado para NF ${nota.nf}`);
    } else if (html.includes('sucesso') || html.includes('emitido') || url.includes('/pj/gerardar')) {
      status = 'SUCCESS';
      mensagem = 'Emitido com sucesso';
      console.log(`[SUCCESS] ${tipo} - DAM emitido com sucesso para NF ${nota.nf}`);
      
      // Tenta baixar o DAM após emissão bem-sucedida
      try {
        console.log(`[DEBUG] Tentando baixar DAM ${tipo} para NF ${nota.nf}...`);
        
        // Verifica se o download está disponível antes de tentar
        const downloadDisponivel = await verificarDownloadDisponivel(driver);
        if (downloadDisponivel) {
          const downloadSucesso = await baixarDAM(driver, nota.nf, tipo);
          if (downloadSucesso) {
            console.log(`[OK] Download do DAM ${tipo} concluído para NF ${nota.nf}`);
          } else {
            console.log(`[WARNING] Falha no download do DAM ${tipo} para NF ${nota.nf}`);
          }
        } else {
          console.log(`[WARNING] Download não disponível para DAM ${tipo} NF ${nota.nf}`);
        }
      } catch (downloadErr) {
        console.error(`[ERROR] Erro no download do DAM ${tipo} para NF ${nota.nf}:`, downloadErr.message);
      }
    } else {
      status = 'UNKNOWN';
      mensagem = 'Status indeterminado - verificar manualmente';
      console.log(`[WARNING] ${tipo} - Status indeterminado para NF ${nota.nf}`);
    }
    
    saveHtml(nota.nf, tipo, html);
  } catch (err) {
    status = 'ERROR';
    mensagem = err.message || String(err);
    console.log(`[ERROR] ${tipo} - Erro na automação para NF ${nota.nf}:`, err.message);
  }
  logExec({ nf: nota.nf, tipo, status, mensagem, url });
  return status === 'SUCCESS';
}

// --- Main ---
async function main() {
  // Limpa dados anteriores antes de iniciar
  limparDadosAnteriores();
  
  // Pergunta as datas antes de iniciar a automação
  const { periodo, vencimento } = await perguntarDatas();

  // Dry-run: só gera JSON e lista operações
  if (dryRun) {
    const dados = await lerPlanilha(file);
    console.log('[DRY-RUN] Operações a serem realizadas:');
    dados.slice(0, limit || undefined).forEach(nota => {
      console.log(`NF ${nota.nf}: FETHAB [${nota.fethab.observacao}] | IMAFIR [${nota.imafir.observacao}]`);
    });
    return;
  }

  const driver = await createDriver();
  try {
    const dados = await lerPlanilha(file);
    const notas = limit > 0 ? dados.slice(0, limit) : dados;

    for (const nota of notas) {
      console.log(`[INFO] Processando NF ${nota.nf}...`);
      
      // FETHAB
      let fethabSucesso = false;
      let fethabTentativas = 0;
      for (let tentativa = 1; tentativa <= 3; tentativa++) {
        fethabTentativas = tentativa;
        console.log(`[INFO] FETHAB - Tentativa ${tentativa}/3 para NF ${nota.nf}`);
        fethabSucesso = await emitirDun(driver, nota, 'FETHAB', periodo, vencimento);
        
        if (fethabSucesso) {
          console.log(`[OK] FETHAB executado com sucesso para NF ${nota.nf} na tentativa ${tentativa}`);
          break;
        } else if (tentativa < 3) {
          console.log(`[RETRY] FETHAB falhou, aguardando 10 segundos antes da próxima tentativa...`);
          await esperarSegundos(10); // Aguarda mais tempo para erros do servidor
        } else {
          console.log(`[ERROR] FETHAB falhou após 3 tentativas para NF ${nota.nf}`);
        }
      }
      
      // Volta para a página inicial antes do IMAFIR
      await driver.get(URL_BASE);
      await esperarSegundos(5); // Aguarda mais tempo para estabilizar

      // IMAFIR
      let imafirSucesso = false;
      let imafirTentativas = 0;
      for (let tentativa = 1; tentativa <= 3; tentativa++) {
        imafirTentativas = tentativa;
        console.log(`[INFO] IMAFIR - Tentativa ${tentativa}/3 para NF ${nota.nf}`);
        imafirSucesso = await emitirDun(driver, nota, 'IMAFIR', periodo, vencimento);
        
        if (imafirSucesso) {
          console.log(`[OK] IMAFIR executado com sucesso para NF ${nota.nf} na tentativa ${tentativa}`);
          break;
        } else if (tentativa < 3) {
          console.log(`[RETRY] IMAFIR falhou, aguardando 10 segundos antes da próxima tentativa...`);
          await esperarSegundos(10); // Aguarda mais tempo para erros do servidor
        } else {
          console.log(`[ERROR] IMAFIR falhou após 3 tentativas para NF ${nota.nf}`);
        }
      }
      
      // Volta para a página inicial para próxima nota
      await driver.get(URL_BASE);
      await esperarSegundos(5); // Aguarda mais tempo para estabilizar
      
      console.log(`[INFO] NF ${nota.nf} finalizada - FETHAB: ${fethabSucesso ? 'OK' : 'ERRO'} (${fethabTentativas}t), IMAFIR: ${imafirSucesso ? 'OK' : 'ERRO'} (${imafirTentativas}t)`);
    }

    console.log('[OK] Fluxo executado para todas as notas.');
  } catch (err) {
    console.error('[ERRO] Falha na automação:', err);
    logExec({ nf: '-', tipo: '-', status: 'ERROR', mensagem: err.message });
  } finally {
    if (!headless) {
      const pauseMs = Number.isFinite(Number(process.env.PAUSE_MS)) ? Number(process.env.PAUSE_MS) : 5000;
      if (pauseMs > 0) {
        console.log(`[INFO] Aguardando ${pauseMs}ms antes de fechar o navegador...`);
        await driver.sleep(pauseMs);
      }
    }
    await driver.quit();
  }
}

main().catch(() => process.exit(1));