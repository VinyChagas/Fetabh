import { By, until } from 'selenium-webdriver';
import fs from 'fs';
import path from 'path';

const DOWNLOADS_DIR = './downloads';
const DEBUG_DIR = './logs/debug';

// Garante que os diretórios existem
if (!fs.existsSync(DOWNLOADS_DIR)) {
  fs.mkdirSync(DOWNLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(DEBUG_DIR)) {
  fs.mkdirSync(DEBUG_DIR, { recursive: true });
}

// --- Função principal para baixar DAM ---
export async function baixarDAM(driver, nf, tipo) {
  let originalWindow = null;
  try {
    console.log(`[DEBUG] Tentando baixar DAM ${tipo} para NF ${nf}...`);
    
    // Salva a janela original
    originalWindow = await driver.getWindowHandle();
    
    // Aguarda novas abas serem abertas (máximo 5 segundos)
    console.log('[DEBUG] Aguardando nova aba do PDF...');
    await driver.sleep(2000);
    
    // Lista todas as janelas/abas disponíveis
    const allWindows = await driver.getAllWindowHandles();
    console.log(`[DEBUG] Total de abas abertas: ${allWindows.length}`);
    
    // Procura pela aba com o PDF
    let pdfWindow = null;
    for (const windowHandle of allWindows) {
      if (windowHandle !== originalWindow) {
        await driver.switchTo().window(windowHandle);
        const currentUrl = await driver.getCurrentUrl();
        console.log(`[DEBUG] Verificando aba: ${currentUrl.substring(0, 80)}...`);
        
        if (currentUrl.includes('/pj/gerardar') || currentUrl.includes('blob:')) {
          console.log('[DEBUG] Aba do PDF encontrada!');
          pdfWindow = windowHandle;
          break;
        }
      }
    }
    
    if (!pdfWindow) {
      // Se não encontrou nova aba, tenta na aba atual
      await driver.switchTo().window(originalWindow);
      const currentUrl = await driver.getCurrentUrl();
      console.log('[DEBUG] Usando aba atual para download do PDF');
      
      if (!currentUrl.includes('/pj/gerardar')) {
        throw new Error(`PDF não encontrado em nenhuma aba. URL atual: ${currentUrl}`);
      }
    }
    
    // Aguarda o PDF carregar completamente
    console.log('[DEBUG] Aguardando PDF carregar...');
    
    // Tenta aguardar o título (pode não existir em blob URLs)
    try {
      await driver.wait(until.titleContains('Impressão de Documento'), 5000);
      console.log('[DEBUG] Título "Impressão de Documento" encontrado');
    } catch (titleErr) {
      console.log('[DEBUG] Título não encontrado, continuando...');
    }
    
    // Aguarda o elemento embed aparecer
    console.log('[DEBUG] Procurando elemento embed...');
    await driver.wait(until.elementLocated(By.css('embed[type="application/pdf"]')), 10000);
    
    // Aguarda mais 2 segundos para garantir carregamento completo
    await driver.sleep(2000);
    
    // Captura o src do PDF
    console.log('[DEBUG] Capturando URL do PDF...');
    const pdfSrc = await driver.executeScript(`
      const embed = document.querySelector('embed[type="application/pdf"]');
      return embed ? embed.src : null;
    `);
    
    if (!pdfSrc) {
      throw new Error('URL do PDF não encontrada no elemento embed');
    }
    
    console.log(`[DEBUG] URL do PDF capturada: ${pdfSrc.substring(0, 50)}...`);
    
    // Faz o download direto do blob/URL
    console.log('[DEBUG] Iniciando download direto do PDF...');
    const pdfContent = await driver.executeScript(`
      return fetch(arguments[0])
        .then(response => response.arrayBuffer())
        .then(buffer => Array.from(new Uint8Array(buffer)));
    `, pdfSrc);
    
    if (!pdfContent || pdfContent.length === 0) {
      throw new Error('Conteúdo do PDF não pôde ser baixado');
    }
    
    // Salva o arquivo
    const fileName = `DAM_${tipo}_NF_${nf}_${new Date().toISOString().slice(0, 10)}.pdf`;
    const filePath = path.join(DOWNLOADS_DIR, fileName);
    
    const buffer = Buffer.from(pdfContent);
    fs.writeFileSync(filePath, buffer);
    
    console.log(`[SUCCESS] DAM ${tipo} para NF ${nf} baixado: ${fileName}`);
    
    // Volta para a janela original
    if (originalWindow) {
      await driver.switchTo().window(originalWindow);
      console.log('[DEBUG] Retornado para janela original');
    }
    
    return true;
    
  } catch (error) {
    console.error(`[ERROR] Falha ao baixar DAM ${tipo} para NF ${nf}:`, error.message);
    
    // Volta para a janela original em caso de erro
    if (originalWindow) {
      try {
        await driver.switchTo().window(originalWindow);
        console.log('[DEBUG] Retornado para janela original após erro');
      } catch (switchErr) {
        console.log('[DEBUG] Erro ao retornar para janela original:', switchErr.message);
      }
    }
    
    // Salva HTML para debug
    try {
      const pageSource = await driver.getPageSource();
      const debugFile = path.join(DEBUG_DIR, `debug_download_${tipo}_${nf}.html`);
      fs.writeFileSync(debugFile, pageSource);
      console.log(`[DEBUG] HTML da página salvo em ${debugFile}`);
    } catch (debugError) {
      console.error('[DEBUG] Erro ao salvar HTML para debug:', debugError.message);
    }
    
    return false;
  }
}

// --- Função para verificar se o download está disponível ---
export async function verificarDownloadDisponivel(driver) {
  try {
    // Verifica se a URL contém indicadores de DAM gerado
    const url = await driver.getCurrentUrl();
    if (url.includes('/pj/gerardar')) {
      console.log('[DEBUG] URL indica DAM gerado com sucesso');
      return true;
    }
    
    // Verifica se há um PDF carregado na página
    try {
      await driver.wait(until.elementLocated(By.css('embed[type="application/pdf"]')), 5000);
      console.log('[DEBUG] PDF encontrado na página');
      return true;
    } catch (err) {
      console.log('[DEBUG] PDF não encontrado na página');
    }
    
    console.log('[DEBUG] Download não parece estar disponível');
    return false;
    
  } catch (err) {
    console.log('[DEBUG] Erro ao verificar disponibilidade do download:', err.message);
    return false;
  }
}
