import 'dotenv/config';
import { Builder } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import { preencherFethab } from './fethab.mjs';
import { preencherImafir } from './imafir.mjs';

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

  options.addArguments(
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--window-size=1366,900'
  );

  if (typeof options.setUserPreferences === 'function') {
    options.setUserPreferences({
      'safebrowsing.enabled': true
    });
  }

  if (process.env.CHROME_BINARY && typeof options.setChromeBinaryPath === 'function') {
    options.setChromeBinaryPath(process.env.CHROME_BINARY);
  }

  return await new Builder().forBrowser('chrome').setChromeOptions(options).build();
}

// ----------
// Main
async function main() {
  const driver = await createDriver();

  try {
    console.log(`[INFO] Headless: ${headless}`);

    const dadosFethab = {
      inscricaoEstadual: INSCRICAO_ESTADUAL,
      periodoReferencia: PERIODO_REF,
      tributo: '8104',
      dataVencimento: '30/09/2025',
      qtd: '32,00',
      informacaoPrevista: 'NF - 3580 - R$ 467,50'
    };

    await preencherFethab(driver, dadosFethab);

    await driver.get(URL_BASE); // volta ao menu para seguir no Imafir

    const dadosImafir = {
      inscricaoEstadual: '1.381.358-94',
      periodoReferencia: '09/2025',
      tributo: '8096',
      dataVencimento: '30/09/2025',
      qtd: '32,00',
      informacaoPrevista: 'NF - 3580 - R$ 311,67'
    };

    await preencherImafir(driver, dadosImafir);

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