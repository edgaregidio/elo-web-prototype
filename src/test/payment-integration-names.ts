import ts from 'typescript'

/**
 * Os nomes das integrações de pagamento. Texto que o usuário lê não os cita
 * (PP-336): trocar a integração não pode obrigar a trocar texto de tela. O
 * glossário de termos neutros ("enviado para pagamento", "pagamento
 * confirmado") vive em `pagana-catalog-apps/docs/`.
 */
// Limites por letra Unicode, não `\b`: para o `\b` do JavaScript "á" não é
// letra, e "Uauá" casaria.
const INTEGRATION_NAME = /(?<![\p{L}\p{N}])(zeev|uau)(?![\p{L}\p{N}])/iu

export interface IntegrationNameHit {
  file: string
  line: number
  text: string
}

/**
 * Onde um arquivo cita uma integração de pagamento em TEXTO — literal de
 * string, template ou texto de JSX.
 *
 * Lido da árvore sintática, não por expressão regular sobre o arquivo: assim
 * comentário não conta (o nome continua livre para explicar o código), nem
 * identificador, nem o caminho de um `import`.
 */
export function findIntegrationNames(file: string, source: string): IntegrationNameHit[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const hits: IntegrationNameHit[] = []

  const visit = (node: ts.Node) => {
    const isText =
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    const isModulePath =
      ts.isStringLiteral(node) &&
      (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent))

    if (isText && !isModulePath && INTEGRATION_NAME.test(node.text)) {
      hits.push({
        file,
        line: tree.getLineAndCharacterOfPosition(node.getStart()).line + 1,
        text: node.text.trim(),
      })
    }
    ts.forEachChild(node, visit)
  }

  visit(tree)
  return hits
}
