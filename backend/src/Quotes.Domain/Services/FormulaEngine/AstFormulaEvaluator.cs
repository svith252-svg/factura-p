using System.Globalization;
using Quotes.Domain.Common;

namespace Quotes.Domain.Services.FormulaEngine;

/// <summary>
/// Evaluador determinista de formulas mediante Lexer + Parser AST recursivo descendente.
/// Prohibido eval() o compilacion dinamica; lista blanca cerrada de funciones.
/// </summary>
public static class AstFormulaEvaluator
{
    public static decimal Evaluate(string expression, IReadOnlyDictionary<string, decimal> variables, bool allowNegativeResult = false)
    {
        if (string.IsNullOrWhiteSpace(expression))
        {
            throw new DomainException("SYNTAX_ERROR", "La formula esta vacia.");
        }

        var tokens = Tokenize(expression);
        var parser = new Parser(tokens);
        var root = parser.ParseExpression();
        if (!parser.IsAtEnd)
        {
            throw new DomainException("SYNTAX_ERROR", $"Token inesperado '{parser.Current.Text}' en la formula.");
        }

        var value = EvaluateNode(root, variables);
        if (!allowNegativeResult && value < 0m)
        {
            throw new DomainException("NEGATIVE_RESULT_FORBIDDEN", "El resultado de la formula no puede ser negativo.");
        }

        return value;
    }

    public static IReadOnlyList<string> ValidateSyntax(string expression, IReadOnlySet<string> allowedIdentifiers)
    {
        if (string.IsNullOrWhiteSpace(expression))
        {
            throw new DomainException("SYNTAX_ERROR", "La formula esta vacia.");
        }

        var tokens = Tokenize(expression);
        var parser = new Parser(tokens);
        var root = parser.ParseExpression();
        if (!parser.IsAtEnd)
        {
            throw new DomainException("SYNTAX_ERROR", $"Token inesperado '{parser.Current.Text}' en la formula.");
        }

        var referenced = new HashSet<string>(StringComparer.Ordinal);
        CollectIdentifiers(root, referenced);
        foreach (var id in referenced)
        {
            if (!allowedIdentifiers.Contains(id))
            {
                throw new DomainException("UNKNOWN_IDENTIFIER", $"Identificador desconocido '{id}' en la formula.");
            }
        }

        return referenced.OrderBy(x => x, StringComparer.Ordinal).ToList();
    }

    private static void CollectIdentifiers(AstNode node, HashSet<string> ids)
    {
        switch (node)
        {
            case IdentifierNode id:
                ids.Add(id.Name);
                break;
            case UnaryNode u:
                CollectIdentifiers(u.Operand, ids);
                break;
            case BinaryNode b:
                CollectIdentifiers(b.Left, ids);
                CollectIdentifiers(b.Right, ids);
                break;
            case ComparisonNode c:
                CollectIdentifiers(c.Left, ids);
                CollectIdentifiers(c.Right, ids);
                break;
            case CallNode call:
                foreach (var arg in call.Arguments)
                {
                    CollectIdentifiers(arg, ids);
                }
                break;
        }
    }

    private static decimal EvaluateNode(AstNode node, IReadOnlyDictionary<string, decimal> variables)
    {
        switch (node)
        {
            case NumberNode n:
                return n.Value;

            case IdentifierNode id:
                if (!variables.TryGetValue(id.Name, out var val))
                {
                    throw new DomainException("UNKNOWN_IDENTIFIER", $"La variable '{id.Name}' no esta definida.");
                }
                return val;

            case UnaryNode u:
                var inner = EvaluateNode(u.Operand, variables);
                return u.Op == "-" ? -inner : inner;

            case BinaryNode b:
                var left = EvaluateNode(b.Left, variables);
                var right = EvaluateNode(b.Right, variables);
                try
                {
                    return b.Op switch
                    {
                        "+" => left + right,
                        "-" => left - right,
                        "*" => left * right,
                        "/" => right == 0m
                            ? throw new DomainException("DIVISION_BY_ZERO", "No se puede dividir entre cero.")
                            : left / right,
                        _ => throw new DomainException("SYNTAX_ERROR", $"Operador desconocido '{b.Op}'.")
                    };
                }
                catch (OverflowException)
                {
                    throw new DomainException("NON_FINITE_RESULT", "El calculo excedio el rango numerico valido.");
                }

            case CallNode call:
                return EvaluateCall(call, variables);

            case ComparisonNode:
                throw new DomainException("SYNTAX_ERROR", "Una comparacion solo puede usarse como condicion dentro de IF(...).");

            default:
                throw new DomainException("SYNTAX_ERROR", "Nodo de formula no soportado.");
        }
    }

    private static decimal EvaluateCall(CallNode call, IReadOnlyDictionary<string, decimal> variables)
    {
        var name = call.Name;
        var args = call.Arguments;

        switch (name)
        {
            case "CEIL":
                EnsureArity(name, args, 1);
                EnsureNoComparison(args[0]);
                return Math.Ceiling(EvaluateNode(args[0], variables));

            case "FLOOR":
                EnsureArity(name, args, 1);
                EnsureNoComparison(args[0]);
                return Math.Floor(EvaluateNode(args[0], variables));

            case "ROUND":
                EnsureArity(name, args, 2);
                EnsureNoComparison(args[0]);
                EnsureNoComparison(args[1]);
                var target = EvaluateNode(args[0], variables);
                var decRaw = EvaluateNode(args[1], variables);
                if (decRaw < 0m || decRaw > 4m || decRaw != Math.Truncate(decRaw))
                {
                    throw new DomainException("INVALID_ARITY", "ROUND(x, n) requiere n entero entre 0 y 4.");
                }
                return Math.Round(target, (int)decRaw, MidpointRounding.AwayFromZero);

            case "MIN":
                EnsureArity(name, args, 2);
                EnsureNoComparison(args[0]);
                EnsureNoComparison(args[1]);
                return Math.Min(EvaluateNode(args[0], variables), EvaluateNode(args[1], variables));

            case "MAX":
                EnsureArity(name, args, 2);
                EnsureNoComparison(args[0]);
                EnsureNoComparison(args[1]);
                return Math.Max(EvaluateNode(args[0], variables), EvaluateNode(args[1], variables));

            case "CEIL_STEP":
                EnsureArity(name, args, 2);
                EnsureNoComparison(args[0]);
                EnsureNoComparison(args[1]);
                var x = EvaluateNode(args[0], variables);
                var step = EvaluateNode(args[1], variables);
                if (step <= 0m)
                {
                    throw new DomainException("DIVISION_BY_ZERO", "El paso comercial en CEIL_STEP debe ser mayor a cero.");
                }
                return Math.Ceiling(x / step) * step;

            case "IF":
                EnsureArity(name, args, 3);
                EnsureNoComparison(args[1]);
                EnsureNoComparison(args[2]);
                bool cond;
                if (args[0] is ComparisonNode cmp)
                {
                    var l = EvaluateNode(cmp.Left, variables);
                    var r = EvaluateNode(cmp.Right, variables);
                    cond = cmp.Op switch
                    {
                        "==" => l == r,
                        "!=" => l != r,
                        ">" => l > r,
                        ">=" => l >= r,
                        "<" => l < r,
                        "<=" => l <= r,
                        _ => false
                    };
                }
                else
                {
                    cond = EvaluateNode(args[0], variables) != 0m;
                }
                // Evaluacion perezosa: solo evalua la rama elegida.
                return cond ? EvaluateNode(args[1], variables) : EvaluateNode(args[2], variables);

            default:
                throw new DomainException("UNKNOWN_FUNCTION", $"La funcion '{name}' no esta permitida.");
        }
    }

    private static void EnsureArity(string name, IReadOnlyList<AstNode> args, int expected)
    {
        if (args.Count != expected)
        {
            throw new DomainException("INVALID_ARITY", $"La funcion {name} requiere exactamente {expected} argumento(s).");
        }
    }

    private static void EnsureNoComparison(AstNode node)
    {
        if (node is ComparisonNode)
        {
            throw new DomainException("SYNTAX_ERROR", "No se esperaba una comparacion en este argumento.");
        }
    }

    private enum TokenKind { Number, Identifier, Operator, Comma, LParen, RParen, End }
    private sealed record Token(TokenKind Kind, string Text);

    private static List<Token> Tokenize(string input)
    {
        var tokens = new List<Token>();
        var i = 0;

        while (i < input.Length)
        {
            var ch = input[i];
            if (char.IsWhiteSpace(ch))
            {
                i++;
                continue;
            }

            if (char.IsAsciiDigit(ch) || ch == '.')
            {
                var start = i;
                var dots = 0;
                while (i < input.Length && (char.IsAsciiDigit(input[i]) || input[i] == '.'))
                {
                    if (input[i] == '.') dots++;
                    if (dots > 1) throw new DomainException("SYNTAX_ERROR", "Numero decimal mal formado.");
                    i++;
                }
                var text = input[start..i];
                if (text == "." || !decimal.TryParse(text, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out _))
                {
                    throw new DomainException("SYNTAX_ERROR", $"Numero invalido '{text}'.");
                }
                tokens.Add(new Token(TokenKind.Number, text));
                continue;
            }

            if (char.IsAsciiLetter(ch) || ch == '_')
            {
                var start = i;
                while (i < input.Length && (char.IsAsciiLetterOrDigit(input[i]) || input[i] == '_'))
                {
                    i++;
                }
                tokens.Add(new Token(TokenKind.Identifier, input[start..i]));
                continue;
            }

            if (ch == ',') { tokens.Add(new Token(TokenKind.Comma, ",")); i++; continue; }
            if (ch == '(') { tokens.Add(new Token(TokenKind.LParen, "(")); i++; continue; }
            if (ch == ')') { tokens.Add(new Token(TokenKind.RParen, ")")); i++; continue; }

            if (i + 1 < input.Length)
            {
                var two = input.Substring(i, 2);
                if (two is "==" or "!=" or ">=" or "<=")
                {
                    tokens.Add(new Token(TokenKind.Operator, two));
                    i += 2;
                    continue;
                }
            }

            if (ch is '+' or '-' or '*' or '/' or '>' or '<')
            {
                tokens.Add(new Token(TokenKind.Operator, ch.ToString()));
                i++;
                continue;
            }

            throw new DomainException("SYNTAX_ERROR", $"Caracter no permitido '{ch}' en la formula.");
        }

        tokens.Add(new Token(TokenKind.End, string.Empty));
        return tokens;
    }

    private sealed class Parser
    {
        private readonly List<Token> _tokens;
        private int _pos;

        public Parser(List<Token> tokens) => _tokens = tokens;
        public Token Current => _tokens[_pos];
        public bool IsAtEnd => Current.Kind == TokenKind.End;

        public AstNode ParseExpression() => ParseComparison();

        private AstNode ParseComparison()
        {
            var left = ParseAdditive();
            if (Current.Kind == TokenKind.Operator && Current.Text is "==" or "!=" or ">" or ">=" or "<" or "<=")
            {
                var op = Current.Text;
                _pos++;
                var right = ParseAdditive();
                return new ComparisonNode(op, left, right);
            }
            return left;
        }

        private AstNode ParseAdditive()
        {
            var node = ParseMultiplicative();
            while (Current.Kind == TokenKind.Operator && Current.Text is "+" or "-")
            {
                var op = Current.Text;
                _pos++;
                node = new BinaryNode(op, node, ParseMultiplicative());
            }
            return node;
        }

        private AstNode ParseMultiplicative()
        {
            var node = ParseUnary();
            while (Current.Kind == TokenKind.Operator && Current.Text is "*" or "/")
            {
                var op = Current.Text;
                _pos++;
                node = new BinaryNode(op, node, ParseUnary());
            }
            return node;
        }

        private AstNode ParseUnary()
        {
            if (Current.Kind == TokenKind.Operator && Current.Text is "+" or "-")
            {
                var op = Current.Text;
                _pos++;
                return new UnaryNode(op, ParseUnary());
            }
            return ParsePrimary();
        }

        private AstNode ParsePrimary()
        {
            if (Current.Kind == TokenKind.Number)
            {
                var val = decimal.Parse(Current.Text, CultureInfo.InvariantCulture);
                _pos++;
                return new NumberNode(val);
            }

            if (Current.Kind == TokenKind.Identifier)
            {
                var name = Current.Text;
                _pos++;
                if (Current.Kind == TokenKind.LParen)
                {
                    _pos++; // '('
                    var args = new List<AstNode>();
                    if (Current.Kind != TokenKind.RParen)
                    {
                        args.Add(ParseExpression());
                        while (Current.Kind == TokenKind.Comma)
                        {
                            _pos++;
                            args.Add(ParseExpression());
                        }
                    }
                    if (Current.Kind != TokenKind.RParen)
                    {
                        throw new DomainException("SYNTAX_ERROR", $"Falta ')' de cierre en la funcion '{name}'.");
                    }
                    _pos++;
                    return new CallNode(name, args);
                }
                return new IdentifierNode(name);
            }

            if (Current.Kind == TokenKind.LParen)
            {
                _pos++;
                var expr = ParseAdditive();
                if (Current.Kind != TokenKind.RParen)
                {
                    throw new DomainException("SYNTAX_ERROR", "Falta parentesis de cierre ')'.");
                }
                _pos++;
                return expr;
            }

            throw new DomainException("SYNTAX_ERROR", $"Expresion inesperada cerca de '{Current.Text}'.");
        }
    }

    private abstract record AstNode;
    private sealed record NumberNode(decimal Value) : AstNode;
    private sealed record IdentifierNode(string Name) : AstNode;
    private sealed record UnaryNode(string Op, AstNode Operand) : AstNode;
    private sealed record BinaryNode(string Op, AstNode Left, AstNode Right) : AstNode;
    private sealed record ComparisonNode(string Op, AstNode Left, AstNode Right) : AstNode;
    private sealed record CallNode(string Name, IReadOnlyList<AstNode> Arguments) : AstNode;
}
