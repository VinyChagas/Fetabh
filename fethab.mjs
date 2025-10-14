import { By, until } from 'selenium-webdriver';

const URL_BASE = 'https://www.sefaz.mt.gov.br/arrecadacao/darlivre/menudarnovo';

// Função auxiliar para aguardar segundos
function esperarSegundos(segundos) {
  return new Promise(resolve => setTimeout(resolve, segundos * 1000));
}

export async function preencherFethab(driver, dados, tempoEspera = 5) {
  try {
    // Validação dos dados obrigatórios
    if (!dados.inscricaoEstadual || !dados.periodoReferencia || !dados.tributo || 
        !dados.dataVencimento || !dados.qtd || !dados.informacaoPrevista) {
      throw new Error('Dados obrigatórios não fornecidos para FETHAB');
    }

    console.log('[DEBUG] Iniciando FETHAB com dados:', {
      inscricaoEstadual: dados.inscricaoEstadual,
      periodoReferencia: dados.periodoReferencia,
      tributo: dados.tributo,
      dataVencimento: dados.dataVencimento,
      qtd: dados.qtd,
      informacaoPrevista: dados.informacaoPrevista
    });

    await driver.get(URL_BASE);
    await driver.wait(until.titleContains('Menu Receita'), 10000);

    const fethabLink = await driver.wait(
      until.elementLocated(By.xpath("//nav//ul/li/a[normalize-space()='FETHAB']")),
      10000
    );
    await driver.wait(until.elementIsVisible(fethabLink), 5000);
    await fethabLink.click();

    const ieInput = await driver.wait(until.elementLocated(By.css('#inscricaoEstadual')), 10000);
    await driver.wait(until.elementIsVisible(ieInput), 5000);
    await ieInput.clear();
    await ieInput.sendKeys(dados.inscricaoEstadual);

    const btnContinuar = await driver.wait(until.elementLocated(By.css('#btnIncluir')), 10000);
    await driver.wait(until.elementIsEnabled(btnContinuar), 5000);
    await btnContinuar.click();

    const periodoInput = await driver.wait(until.elementLocated(By.css('#periodoReferencia')), 10000);
    await driver.wait(until.elementIsVisible(periodoInput), 5000);
    await periodoInput.click();
    await periodoInput.clear();
    await periodoInput.sendKeys(dados.periodoReferencia);

    const tributoLocator = By.css('#tributo');
    let tributoSelect = await driver.wait(until.elementLocated(tributoLocator), 10000);
    await driver.wait(until.elementIsVisible(tributoSelect), 5000);
    await driver.executeScript(
      "arguments[0].value = arguments[1]; arguments[0].dispatchEvent(new Event('change'));",
      tributoSelect,
      dados.tributo
    );

    const vencimentoInput = await driver.wait(until.elementLocated(By.css('#dataVencimento')), 10000);
    await vencimentoInput.clear();
    await vencimentoInput.sendKeys(dados.dataVencimento);

    const infoInput = await driver.wait(until.elementLocated(By.css('#informacaoPrevista')), 10000);
    await infoInput.clear();
    await infoInput.sendKeys(dados.informacaoPrevista);

    const qtdInput = await driver.wait(until.elementLocated(By.css('#qtd')), 10000);
    await qtdInput.clear();
    await qtdInput.sendKeys(dados.qtd);

    // Aguarda 3 segundos antes de clicar em Emitir para estabilizar
    console.log('[INFO] Aguardando 3 segundos antes de emitir DAM...');
    await esperarSegundos(3);

    // Garante que o tributo está selecionado ANTES de emitir (após o delay)
    console.log('[DEBUG] Re-selecionando tributo após delay...');
    const tributoSelectFinal = await driver.wait(until.elementLocated(By.css('#tributo')), 10000);
    await driver.wait(until.elementIsVisible(tributoSelectFinal), 5000);
    await driver.executeScript(
      "arguments[0].value = arguments[1]; arguments[0].dispatchEvent(new Event('change'));",
      tributoSelectFinal,
      dados.tributo
    );
    console.log(`[DEBUG] Tributo re-selecionado: ${dados.tributo}`);

    // Re-preenche quantidade que foi limpa após selecionar tributo
    console.log('[DEBUG] Re-preenchendo campo quantidade...');
    const qtdInputFinal = await driver.wait(until.elementLocated(By.css('#qtd')), 10000);
    await driver.wait(until.elementIsVisible(qtdInputFinal), 5000);
    await qtdInputFinal.clear();
    await qtdInputFinal.sendKeys(dados.qtd);
    console.log(`[DEBUG] Quantidade re-preenchida: ${dados.qtd}`);

    const btnEmitir = await driver.wait(until.elementLocated(By.css('#btnIncluir')), 10000);
    await driver.wait(until.elementIsEnabled(btnEmitir), 5000);
    await btnEmitir.click();

    // Aguarda tempo definido antes de continuar
    await esperarSegundos(tempoEspera);

    // Aguarda a URL de confirmação ou algum elemento que só aparece após sucesso
    await driver.wait(until.urlContains('/pj/gerardar'), 10000);

    console.log('[OK] DAM FETHAB emitido com sucesso!');
  } catch (err) {
    console.error('[ERRO] Falha na automação do FETHAB:', err);
    throw err;
  }
}
