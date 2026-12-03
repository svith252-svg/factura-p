export type FormulaErrorCode =
  | 'SYNTAX_ERROR'
  | 'UNKNOWN_IDENTIFIER'
  | 'UNKNOWN_FUNCTION'
  | 'INVALID_ARITY'
  | 'DIVISION_BY_ZERO'
  | 'NEGATIVE_RESULT_FORBIDDEN'
  | 'NON_FINITE_RESULT'
  | 'UNIT_MISMATCH';

export class FormulaError extends Error {
  readonly errorCode: FormulaErrorCode;

  constructor(errorCode: FormulaErrorCode, message: string) {
    super(message);
    this.errorCode = errorCode;
  }
}

export function roundAwayFromZero(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const scaled = Math.abs(value) * factor;
  // Compensar imprecision binaria minima (ej. 1.005 * 100 = 100.49999999999999)
  const roundedAbs = Math.floor(scaled + 0.5 + 1e-11) / factor;
  return value < 0 ? -roundedAbs : roundedAbs;
}

type TokenKind = 'Number' | 'Identifier' | 'Operator' | 'Comma' | 'LParen' | 'RParen' | 'End';

interface Token {
  kind: TokenKind;
  text: string;
}

type AstNode =
  | { type: 'Number'; value: number }
  | { type: 'Identifier'; name: string }
  | { type: 'Unary'; op: '+' | '-'; operand: AstNode }
  | { type: 'Binary'; op: '+' | '-' | '*' | '/'; left: AstNode; right: AstNode }
  | { type: 'Comparison'; op: '==' | '!=' | '>' | '>=' | '<' | '<='; left: AstNode; right: AstNode }
  | { type: 'Call'; name: string; args: AstNode[] };

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input.charAt(i);
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (/\d/.test(ch) || ch === '.') {
      const start = i;
      let dots = 0;
      while (i < input.length && (/\d/.test(input.charAt(i)) || input.charAt(i) === '.')) {
        if (input.charAt(i) === '.') dots++;
        if (dots > 1) throw new FormulaError('SYNTAX_ERROR', 'Número decimal mal formado.');
        i++;
      }
      const text = input.slice(start, i);
      if (text === '.' || !Number.isFinite(Number(text))) {
        throw new FormulaError('SYNTAX_ERROR', `Número inválido '${text}'.`);
      }
      tokens.push({ kind: 'Number', text });
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      while (i < input.length && /[A-Za-z0-9_]/.test(input.charAt(i))) {
        i++;
      }
      tokens.push({ kind: 'Identifier', text: input.slice(start, i) });
      continue;
    }

    if (ch === ',') {
      tokens.push({ kind: 'Comma', text: ',' });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'LParen', text: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'RParen', text: ')' });
      i++;
      continue;
    }

    const two = input.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '>=' || two === '<=') {
      tokens.push({ kind: 'Operator', text: two });
      i += 2;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '>' || ch === '<') {
      tokens.push({ kind: 'Operator', text: ch });
      i++;
      continue;
    }

    throw new FormulaError('SYNTAX_ERROR', `Carácter no permitido '${ch}' en la fórmula.`);
  }

  tokens.push({ kind: 'End', text: '' });
  return tokens;
}

class Parser {
  private pos = 0;

  constructor(private readonly tokens: Token[]) {}

  get current(): Token {
    return this.tokens[this.pos] ?? { kind: 'End', text: '' };
  }

  private peek(): Token {
    return this.tokens[this.pos] ?? { kind: 'End', text: '' };
  }

  get isAtEnd(): boolean {
    return this.current.kind === 'End';
  }

  parseExpression(): AstNode {
    return this.parseComparison();
  }

  private parseComparison(): AstNode {
    const left = this.parseAdditive();
    const cur = this.current;
    if (
      cur.kind === 'Operator' &&
      (cur.text === '==' ||
        cur.text === '!=' ||
        cur.text === '>' ||
        cur.text === '>=' ||
        cur.text === '<' ||
        cur.text === '<=')
    ) {
      this.pos++;
      const right = this.parseAdditive();
      return { type: 'Comparison', op: cur.text, left, right };
    }
    return left;
  }

  private parseAdditive(): AstNode {
    let node = this.parseMultiplicative();
    while (this.current.kind === 'Operator' && (this.current.text === '+' || this.current.text === '-')) {
      const op = this.current.text as '+' | '-';
      this.pos++;
      node = { type: 'Binary', op, left: node, right: this.parseMultiplicative() };
    }
    return node;
  }

  private parseMultiplicative(): AstNode {
    let node = this.parseUnary();
    while (this.current.kind === 'Operator' && (this.current.text === '*' || this.current.text === '/')) {
      const op = this.current.text as '*' | '/';
      this.pos++;
      node = { type: 'Binary', op, left: node, right: this.parseUnary() };
    }
    return node;
  }

  private parseUnary(): AstNode {
    if (this.current.kind === 'Operator' && (this.current.text === '+' || this.current.text === '-')) {
      const op = this.current.text as '+' | '-';
      this.pos++;
      return { type: 'Unary', op, operand: this.parseUnary() };
    }
    return this.parsePrimary();
  }

  private parsePrimary(): AstNode {
    const cur = this.current;
    if (cur.kind === 'Number') {
      this.pos++;
      return { type: 'Number', value: Number(cur.text) };
    }

    if (cur.kind === 'Identifier') {
      const name = cur.text;
      this.pos++;
      if (this.peek().kind === 'LParen') {
        this.pos++;
        const args: AstNode[] = [];
        if (this.peek().kind !== 'RParen') {
          args.push(this.parseExpression());
          while (this.peek().kind === 'Comma') {
            this.pos++;
            args.push(this.parseExpression());
          }
        }
        if (this.peek().kind !== 'RParen') {
          throw new FormulaError('SYNTAX_ERROR', `Falta ')' de cierre en la función '${name}'.`);
        }
        this.pos++;
        return { type: 'Call', name, args };
      }
      return { type: 'Identifier', name };
    }

    if (cur.kind === 'LParen') {
      this.pos++;
      const expr = this.parseAdditive();
      if (this.peek().kind !== 'RParen') {
        throw new FormulaError('SYNTAX_ERROR', "Falta paréntesis de cierre ')'.");
      }
      this.pos++;
      return expr;
    }

    throw new FormulaError('SYNTAX_ERROR', `Expresión inesperada cerca de '${cur.text}'.`);
  }
}

function evaluateNode(node: AstNode, variables: Record<string, number>): number {
  switch (node.type) {
    case 'Number':
      return node.value;

    case 'Identifier': {
      const val = variables[node.name];
      if (val === undefined) {
        throw new FormulaError('UNKNOWN_IDENTIFIER', `La variable '${node.name}' no está definida.`);
      }
      return val;
    }

    case 'Unary': {
      const inner = evaluateNode(node.operand, variables);
      return node.op === '-' ? -inner : inner;
    }

    case 'Binary': {
      const left = evaluateNode(node.left, variables);
      const right = evaluateNode(node.right, variables);
      let result: number;
      if (node.op === '+') result = left + right;
      else if (node.op === '-') result = left - right;
      else if (node.op === '*') result = left * right;
      else {
        if (right === 0) throw new FormulaError('DIVISION_BY_ZERO', 'No se puede dividir entre cero.');
        result = left / right;
      }
      if (!Number.isFinite(result)) {
        throw new FormulaError('NON_FINITE_RESULT', 'El cálculo produjo un valor no finito.');
      }
      return result;
    }

    case 'Call':
      return evaluateCall(node.name, node.args, variables);

    case 'Comparison':
      throw new FormulaError('SYNTAX_ERROR', 'Una comparación solo puede usarse como condición en IF(...).');
  }
}

function ensureArity(name: string, args: AstNode[], expected: number): void {
  if (args.length !== expected) {
    throw new FormulaError('INVALID_ARITY', `La función ${name} requiere exactamente ${expected} argumento(s).`);
  }
}

function ensureNoComparison(node: AstNode | undefined): AstNode {
  if (!node || node.type === 'Comparison') {
    throw new FormulaError('SYNTAX_ERROR', 'No se esperaba una comparación en este argumento.');
  }
  return node;
}

function evaluateCall(name: string, args: AstNode[], variables: Record<string, number>): number {
  switch (name) {
    case 'CEIL': {
      ensureArity(name, args, 1);
      return Math.ceil(evaluateNode(ensureNoComparison(args[0]), variables));
    }
    case 'FLOOR': {
      ensureArity(name, args, 1);
      return Math.floor(evaluateNode(ensureNoComparison(args[0]), variables));
    }
    case 'ROUND': {
      ensureArity(name, args, 2);
      const target = evaluateNode(ensureNoComparison(args[0]), variables);
      const decRaw = evaluateNode(ensureNoComparison(args[1]), variables);
      if (decRaw < 0 || decRaw > 4 || !Number.isInteger(decRaw)) {
        throw new FormulaError('INVALID_ARITY', 'ROUND(x, n) requiere n entero entre 0 y 4.');
      }
      return roundAwayFromZero(target, decRaw);
    }
    case 'MIN': {
      ensureArity(name, args, 2);
      return Math.min(
        evaluateNode(ensureNoComparison(args[0]), variables),
        evaluateNode(ensureNoComparison(args[1]), variables)
      );
    }
    case 'MAX': {
      ensureArity(name, args, 2);
      return Math.max(
        evaluateNode(ensureNoComparison(args[0]), variables),
        evaluateNode(ensureNoComparison(args[1]), variables)
      );
    }
    case 'CEIL_STEP': {
      ensureArity(name, args, 2);
      const x = evaluateNode(ensureNoComparison(args[0]), variables);
      const step = evaluateNode(ensureNoComparison(args[1]), variables);
      if (step <= 0) {
        throw new FormulaError('DIVISION_BY_ZERO', 'El paso comercial en CEIL_STEP debe ser mayor a cero.');
      }
      return roundAwayFromZero(Math.ceil(roundAwayFromZero(x / step, 8)) * step, 4);
    }
    case 'IF': {
      ensureArity(name, args, 3);
      const condNode = args[0]!;
      const trueNode = ensureNoComparison(args[1]);
      const falseNode = ensureNoComparison(args[2]);
      let cond: boolean;
      if (condNode.type === 'Comparison') {
        const l = evaluateNode(condNode.left, variables);
        const r = evaluateNode(condNode.right, variables);
        cond =
          condNode.op === '=='
            ? l === r
            : condNode.op === '!='
              ? l !== r
              : condNode.op === '>'
                ? l > r
                : condNode.op === '>='
                  ? l >= r
                  : condNode.op === '<'
                    ? l < r
                    : l <= r;
      } else {
        cond = evaluateNode(condNode, variables) !== 0;
      }
      // Evaluacion perezosa: solo evalua la rama elegida.
      return cond ? evaluateNode(trueNode, variables) : evaluateNode(falseNode, variables);
    }
    default:
      throw new FormulaError('UNKNOWN_FUNCTION', `La función '${name}' no está permitida.`);
  }
}

export function evaluateFormula(
  expression: string,
  variables: Record<string, number>,
  allowNegativeResult = false
): number {
  if (!expression || expression.trim().length === 0) {
    throw new FormulaError('SYNTAX_ERROR', 'La fórmula está vacía.');
  }

  const tokens = tokenize(expression);
  const parser = new Parser(tokens);
  const root = parser.parseExpression();
  if (!parser.isAtEnd) {
    throw new FormulaError('SYNTAX_ERROR', `Token inesperado '${parser.current.text}' en la fórmula.`);
  }

  const result = evaluateNode(root, variables);
  if (!Number.isFinite(result)) {
    throw new FormulaError('NON_FINITE_RESULT', 'El cálculo produjo un valor no finito.');
  }
  if (!allowNegativeResult && result < 0) {
    throw new FormulaError('NEGATIVE_RESULT_FORBIDDEN', 'El resultado de la fórmula no puede ser negativo.');
  }
  return result;
}

function collectIdentifiers(node: AstNode, ids: Set<string>): void {
  switch (node.type) {
    case 'Identifier':
      ids.add(node.name);
      break;
    case 'Unary':
      collectIdentifiers(node.operand, ids);
      break;
    case 'Binary':
    case 'Comparison':
      collectIdentifiers(node.left, ids);
      collectIdentifiers(node.right, ids);
      break;
    case 'Call':
      for (const arg of node.args) collectIdentifiers(arg, ids);
      break;
  }
}

export function validateFormulaSyntax(expression: string, allowedIdentifiers: Set<string>): string[] {
  if (!expression || expression.trim().length === 0) {
    throw new FormulaError('SYNTAX_ERROR', 'La fórmula está vacía.');
  }
  const tokens = tokenize(expression);
  const parser = new Parser(tokens);
  const root = parser.parseExpression();
  if (!parser.isAtEnd) {
    throw new FormulaError('SYNTAX_ERROR', `Token inesperado '${parser.current.text}' en la fórmula.`);
  }

  const referenced = new Set<string>();
  collectIdentifiers(root, referenced);
  for (const id of referenced) {
    if (!allowedIdentifiers.has(id)) {
      throw new FormulaError('UNKNOWN_IDENTIFIER', `Identificador desconocido '${id}' en la fórmula.`);
    }
  }
  return Array.from(referenced).sort();
}
