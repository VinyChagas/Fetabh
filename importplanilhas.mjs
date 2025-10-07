import xlsx from 'xlsx';
import fs from 'fs';
import path from 'path';

/**
 * Lê a planilha Excel e retorna os dados em formato JSON padronizado.
 * @param {string} caminhoArquivo - Caminho do arquivo Excel.
 * @returns {Promise<Array>} - Array de objetos com dados das notas fiscais e retenções.
 */
export async function lerPlanilha(caminhoArquivo) {
  const workbook = xlsx.readFile(caminhoArquivo);
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const range = xlsx.utils.decode_range(sheet['!ref']);
  const resultado = [];
  const ignorados = [];

  // Mapeamento de colunas (ajuste conforme necessário)
  // E: NF, L: PESO, O: OBS_FETHAB, S: OBS_IMAFIR
  const COL_NF = 'E';
  const COL_PESO = 'L';
  const COL_OBS_FETHAB = 'O';
  const COL_OBS_IMAFIR = 'S';

  for (let rowNum = 3; rowNum <= range.e.r; rowNum++) { // começa na linha 4 (índice 3)
    const cellNF = sheet[`${COL_NF}${rowNum + 1}`];
    const cellPESO = sheet[`${COL_PESO}${rowNum + 1}`];
    const cellOBS_FETHAB = sheet[`${COL_OBS_FETHAB}${rowNum + 1}`];
    const cellOBS_IMAFIR = sheet[`${COL_OBS_IMAFIR}${rowNum + 1}`];

    // Normalização dos dados
    let nf = cellNF ? String(cellNF.v).replace(/\.0$/, '').trim() : '';
    let pesoRaw = cellPESO ? String(cellPESO.v).replace(',', '.').trim() : '';
    let peso = parseFloat(pesoRaw);
    let obsFethab = cellOBS_FETHAB ? String(cellOBS_FETHAB.v).trim() : '';
    let obsImafir = cellOBS_IMAFIR ? String(cellOBS_IMAFIR.v).trim() : '';

    // Validação
    if (!nf || isNaN(peso) || peso <= 0) {
      ignorados.push({
        linha: rowNum + 1,
        motivo: `NF ou PESO inválido`,
        nf,
        peso: pesoRaw
      });
      continue;
    }

    // Cálculo dos valores
    const valorFethab = Number((peso * 14.6094).toFixed(2));
    const valorImafir = Number((peso * 9.7396).toFixed(2));

    // Observação de fallback
    if (!obsFethab) obsFethab = `NF-${nf} - R$ ${valorFethab.toFixed(2).replace('.', ',')}`;
    if (!obsImafir) obsImafir = `NF-${nf} - R$ ${valorImafir.toFixed(2).replace('.', ',')}`;

    resultado.push({
      nf,
      peso_ton: peso,
      fethab: {
        codigo: '8104',
        observacao: obsFethab,
        valor: valorFethab
      },
      imafir: {
        codigo: '8096',
        observacao: obsImafir,
        valor: valorImafir
      }
    });
  }

  // Salva o JSON de saída
  const outputDir = path.resolve('./output');
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, 'data.json'), JSON.stringify(resultado, null, 2), 'utf-8');

  // Loga resumo
  console.log(`[INFO] Linhas processadas: ${resultado.length}`);
  if (ignorados.length) {
    console.log(`[WARN] Linhas ignoradas: ${ignorados.length}`);
    ignorados.forEach(l => console.log(`[WARN] Linha ${l.linha}: ${l.motivo} (NF: ${l.nf}, PESO: ${l.peso})`));
    fs.writeFileSync(path.join(outputDir, 'ignorados.json'), JSON.stringify(ignorados, null, 2), 'utf-8');
  }

  return resultado;
}