import ts from 'typescript'

/**
 * Os nomes das integrações de pagamento. Texto que o usuário lê não os cita
 * (PP-336): trocar a integração não pode obrigar a trocar texto de tela. O
 * glossário de termos neutros ("enviado para pagamento", "pagamento
 * confirmado") vive em `pagana-catalog-apps/docs/`.
 */
// Limites por letra Unicode, não `\b`: para o `\b` do JavaScript "á" não é
// letra, e "Uauá" casaria. O `_` também conta como letra: `sent_to_zeev` é
// valor de API, não frase.
const INTEGRATION_NAME = /(?<![\p{L}\p{N}_])(zeev|uau)(?![\p{L}\p{N}_])/iu

/**
 * Strings que nunca chegam à tela: caminho de módulo (`import`/`export`
 * estático e `import()` dinâmico), literal em posição de tipo e chave de
 * acesso (`obj['x']`).
 */
function isNotUserText(node: ts.StringLiteral): boolean {
  const { parent } = node
  return (
    ts.isImportDeclaration(parent) ||
    ts.isExportDeclaration(parent) ||
    (ts.isCallExpression(parent) && parent.expression.kind === ts.SyntaxKind.ImportKeyword) ||
    ts.isLiteralTypeNode(parent) ||
    (ts.isElementAccessExpression(parent) && parent.argumentExpression === node)
  )
}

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
 * identificador, nem string que não vira texto (ver `isNotUserText`).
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
    const isSkipped = ts.isStringLiteral(node) && isNotUserText(node)

    if (isText && !isSkipped && INTEGRATION_NAME.test(node.text)) {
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
