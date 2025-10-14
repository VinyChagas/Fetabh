import { By, until } from 'selenium-webdriver';

// Função auxiliar para aguardar segundos
function esperarSegundos(segundos) {
  return new Promise(resolve => setTimeout(resolve, segundos * 1000));
}

export async function preencherImafir(driver, dados, tempoEspera = 5) {
  try {
    // Validação dos dados obrigatórios
    if (!dados.inscricaoEstadual || !dados.periodoReferencia || !dados.tributo || 
        !dados.dataVencimento || !dados.qtd || !dados.informacaoPrevista) {
      throw new Error('Dados obrigatórios não fornecidos para IMAFIR');
    }

    console.log('[DEBUG] Iniciando IMAFIR com dados:', {
      inscricaoEstadual: dados.inscricaoEstadual,
      periodoReferencia: dados.periodoReferencia,
      tributo: dados.tributo,
      dataVencimento: dados.dataVencimento,
      qtd: dados.qtd,
      informacaoPrevista: dados.informacaoPrevista
    });

    // 1. Acessa a URL inicial
    await driver.get('https://www.sefaz.mt.gov.br/arrecadacao/darlivre/menudarnovo');
    await driver.wait(until.titleContains('Menu Receita'), 10000);

    // 2. Clica no menu "CONTRIBUIÇÕES"
    const contribuicoesLink = await driver.wait(
      until.elementLocated(By.css('nav > ul > li:nth-of-type(6) > a')),
      10000
    );
    await driver.wait(until.elementIsVisible(contribuicoesLink), 5000);
    await contribuicoesLink.click();

    // 3. Preenche Inscrição Estadual
    const ieInput = await driver.wait(until.elementLocated(By.css('#inscricaoEstadual')), 10000);
    await driver.wait(until.elementIsVisible(ieInput), 5000);
    await ieInput.clear();
    await ieInput.sendKeys(dados.inscricaoEstadual);

    // 4. Clica em "Continuar"
    const btnContinuar = await driver.wait(until.elementLocated(By.css('#btnIncluir')), 10000);
    await driver.wait(until.elementIsEnabled(btnContinuar), 5000);
    await btnContinuar.click();

    // 5. Preenche os demais campos
    const periodoInput = await driver.wait(until.elementLocated(By.css('#periodoReferencia')), 10000);
    await driver.wait(until.elementIsVisible(periodoInput), 5000);
    await periodoInput.click(); // Clica antes de limpar (mesmo padrão do FETHAB)
    await periodoInput.clear();
    await periodoInput.sendKeys(dados.periodoReferencia);

    const tributoSelect = await driver.wait(until.elementLocated(By.css('#tributo')), 10000);
    await driver.wait(until.elementIsVisible(tributoSelect), 5000);
    await driver.executeScript(
      "arguments[0].value = arguments[1]; arguments[0].dispatchEvent(new Event('change'));",
      tributoSelect,
      dados.tributo
    );

    console.log(`[DEBUG] Tributo selecionado: ${dados.tributo}`);

    // Aguarda o campo de vencimento aparecer/recarregar após selecionar o tributo
    await driver.wait(until.elementLocated(By.css('#dataVencimento')), 10000);

    const vencimentoInput = await driver.wait(until.elementLocated(By.css('#dataVencimento')), 10000);
    await vencimentoInput.clear();
    await vencimentoInput.sendKeys(dados.dataVencimento);

    const infoInput = await driver.wait(until.elementLocated(By.css('#informacaoPrevista')), 10000);
    await infoInput.clear();
    await infoInput.sendKeys(dados.informacaoPrevista);

    const qtdInput = await driver.wait(until.elementLocated(By.css('#qtd')), 10000);
    await driver.wait(until.elementIsVisible(qtdInput), 5000);
    await qtdInput.clear();
    await qtdInput.sendKeys(dados.qtd);
    
    console.log(`[DEBUG] Campo quantidade preenchido com: ${dados.qtd}`);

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

    // 6. Clica em "Emitir"
    const btnEmitir = await driver.wait(until.elementLocated(By.css('#btnIncluir')), 10000);
    await driver.wait(until.elementIsEnabled(btnEmitir), 5000);
    await btnEmitir.click();

    console.log('[INFO] Botão Emitir clicado, aguardando processamento...');

    // Aguarda tempo definido antes de continuar
    await esperarSegundos(tempoEspera);

    // 7. Aguarda confirmação de emissão do DAM
    await driver.wait(until.urlContains('/pj/gerardar'), 10000);

    console.log('[OK] DAM IMAFIR emitido com sucesso!');
  } catch (err) {
    console.error('[ERRO] Falha na automação do IMAFIR:', err);
    throw err;
  }
}