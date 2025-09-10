import 'dotenv/config';
import { Builder, By, Key, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';

/**
 * Configurações
 */
const URL_BASE = 'https://www.sefaz.mt.gov.br/arrecadacao/darlivre/menudarnovo';

// Valores de exemplo (troque conforme sua planilha/fluxo)
const INSCRICAO_ESTADUAL = process.env.IE || '13.813.589-4';
const PERIODO_REF = process.env.PER || '08/2025'; // MM/AAAA
const headless = ['1', 'true', 'yes', 'on'].includes(String(process.env.HEADLESS).toLowerCase());

async function createDriver() {
  const options = new chrome.Options();

  if (headless) {
    options.addArguments('--headless=new');
  }

  // Boas práticas para estabilidade
  options.addArguments(
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--window-size=1366,900'
  );

  // (De experiências anteriores suas) habilitar downloads de arquivos potencialmente “suspeitos”
  // NOTE: Nem sempre necessário aqui, mas não atrapalha
  if (typeof options.setUserPreferences === 'function') {
    options.setUserPreferences({
      'safebrowsing.enabled': true
    });
  }

  // Permitir informar caminho do Chrome manualmente, se necessário
  if (process.env.CHROME_BINARY && typeof options.setChromeBinaryPath === 'function') {
    options.setChromeBinaryPath(process.env.CHROME_BINARY);
  }

  return await new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

async function main() {
  const driver = await createDriver();

  try {
    console.log(`[INFO] Headless: ${headless}`);
    // 1) Abrir a página inicial
    await driver.get(URL_BASE);
    await driver.wait(until.titleContains('Menu Receita'), 10000);

    // 2) Clicar em "FETHAB"
    //   Seletores possíveis (da sua gravação): link "FETHAB" no nav.
    //   Preferimos localizar pelo texto do <a>.
    const fethabLink = await driver.wait(
      until.elementLocated(By.xpath("//nav//ul/li/a[normalize-space()='FETHAB']")),
      10000
    );
    await driver.wait(until.elementIsVisible(fethabLink), 5000);
    await fethabLink.click();

    // A navegação para a tela de contribuinte pode mudar o conteúdo;
    // vamos aguardar um elemento-chave: #inscricaoEstadual
    const ieInput = await driver.wait(until.elementLocated(By.css('#inscricaoEstadual')), 10000);
    await driver.wait(until.elementIsVisible(ieInput), 5000);

    // 3) Preencher Inscrição Estadual
    await ieInput.clear();
    await ieInput.sendKeys(INSCRICAO_ESTADUAL);

    // 4) Clicar em "Continuar" (#btnIncluir)
    const btnContinuar = await driver.wait(until.elementLocated(By.css('#btnIncluir')), 10000);
    await driver.wait(until.elementIsEnabled(btnContinuar), 5000);
    await btnContinuar.click();

    // A página pode recarregar o mesmo menu ou avançar de etapa.
    // Vamos aguardar o campo de período (#periodoReferencia).
    const periodoInput = await driver.wait(until.elementLocated(By.css('#periodoReferencia')), 10000);
    await driver.wait(until.elementIsVisible(periodoInput), 5000);

    // 5) Preencher Período de Referência (MM/AAAA)
    await periodoInput.click();
    await periodoInput.clear();
    await periodoInput.sendKeys(PERIODO_REF);

    // [Opcional] Se houver um botão para confirmar esse período, clique aqui.
    // Exemplo hipotético:
    // const btnOk = await driver.findElement(By.xpath("//button[normalize-space()='OK' or normalize-space()='Confirmar']"));
    // await btnOk.click();

    // Pequena confirmação visual (pode trocar por uma asserção específica da sua regra)
    console.log('[OK] Fluxo executado sem erros até o período de referência.');
  } catch (err) {
    console.error('[ERRO] Falha na automação:', err);
    throw err;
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