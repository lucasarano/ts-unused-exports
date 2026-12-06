import * as ts from 'typescript';

import { FromWhat, getFromText } from './common';
import {
  findAllChildrenOfKind,
  findFirstChildOfKind,
  recurseIntoChildren,
} from './util';

import { namespaceBlacklist } from './blacklists';

// Parse Dynamic Imports

export const mayContainDynamicImports = (node: ts.Node): boolean =>
  !namespaceBlacklist.includes(node.kind) && node.getText().includes('import(');

type WithExpression = ts.Node & {
  expression: ts.Expression;
};

function isWithExpressionBoolean(node: ts.Node): boolean {
  const myInterface = node as WithExpression;
  return !!myInterface.expression;
}

function isWithExpression(node: ts.Node): node is WithExpression {
  return isWithExpressionBoolean(node);
}

const parseDereferencedLambdaParamsToTypes = (
  paramName: string,
  lambda: ts.Node,
): string[] => {
  const types: string[] = [];

  const usagePrefix = `${paramName}.`;
  recurseIntoChildren(lambda, (child) => {
    if (child.getText().startsWith(usagePrefix)) {
      const usage = child.getText().substring(usagePrefix.length);
      types.push(usage);
    }

    return true;
  });

  return types;
};

const hasBracesLike = (
  paramList: string,
  openBrace: string,
  closeBrace: string,
): boolean => {
  return paramList.startsWith(openBrace) && paramList.endsWith(closeBrace);
};

const parseDestructuredLambdaParamsToTypes = (paramList: string): string[] => {
  if (hasBracesLike(paramList, '{', '}')) {
    const names = paramList.substring(1, paramList.length - 1);

    return names
      .split(',')
      .map((n) => (n.includes(':') ? n.split(':')[0] : n))
      .map((n) => n.trim());
  }

  return [paramList];
};

/* Handle lambdas where the content uses imported types, via dereferencing.
 * example:
 * A_imported => {
 *   console.log(A_imported.A);
 * }
 */
const findLambdasWithDereferencing = (node: ts.Node): string[] => {
  const what: string[] = [];

  const processLambda = (lambda: ts.Node): void => {
    if (lambda.getChildCount() === 3) {
      const paramName = lambda.getChildren()[0].getText();

      parseDereferencedLambdaParamsToTypes(paramName, lambda).forEach((t) =>
        what.push(t),
      );
    } else if (
      lambda.getChildCount() === 5 &&
      lambda.getChildAt(1).kind == ts.SyntaxKind.SyntaxList
    ) {
      const paramNames = lambda.getChildren()[1].getText();

      parseDestructuredLambdaParamsToTypes(paramNames).forEach((p) => {
        what.push(p);
        parseDereferencedLambdaParamsToTypes(p, lambda).forEach((t) =>
          what.push(t),
        );
      });
    }
  };

  const firstArrow = findFirstChildOfKind(node, ts.SyntaxKind.ArrowFunction);
  if (firstArrow) {
    processLambda(firstArrow);
  }

  return what;
};

const addImportViaLambda = (
  node: ts.Node,
  from: string,
  addImport: (fw: FromWhat) => void,
): boolean => {
  const whatFromLambda = findLambdasWithDereferencing(node);
  const what = ['default'].concat(whatFromLambda);

  addImport({
    from: getFromText(from),
    what,
  });

  return whatFromLambda.length !== 0;
};

type ExpressionParser = (
  expr: ts.Expression,
  addImport: (fw: FromWhat) => void,
) => boolean;

const tryParseImportExpression: ExpressionParser = (
  expr: ts.Expression,
  addImport: (fw: FromWhat) => void,
): boolean => {
  const callExpression = findFirstChildOfKind(
    expr,
    ts.SyntaxKind.CallExpression,
  );
  if (!callExpression?.getText().startsWith('import')) {
    return false;
  }

  const syntaxListWithFrom = findFirstChildOfKind(
    callExpression,
    ts.SyntaxKind.SyntaxList,
  );
  if (!syntaxListWithFrom) {
    return false;
  }

  const from = syntaxListWithFrom.getText();

  return addImportViaLambda(expr, from, addImport);
};

const tryParseExpression: ExpressionParser = (
  expr: ts.Expression,
  addImport: (fw: FromWhat) => void,
): boolean => {
  if (expr.getText().startsWith('import')) {
    return tryParseImportExpression(expr, addImport);
  }

  // Handle complex expressions, where the 'import' is buried in a tree.
  // Example: see test with Promise.all[]
  recurseIntoChildren(expr, (node) => {
    if (isWithExpressionBoolean(node) && node.getText().startsWith('import')) {
      tryParseImportExpression(node as ts.Expression, addImport);
    }

    return true;
  });

  return false;
};

// note: JSX Attributes do not show up as children.
const handleImportWithJsxAttributes = (
  attributes: ts.JsxAttributes,
  addImport: (fw: FromWhat) => void,
): void => {
  attributes.properties.forEach((prop) => {
    if (ts.isJsxAttribute(prop)) {
      if (
        prop.initializer &&
        ts.isJsxExpression(prop.initializer) &&
        prop.initializer.expression
      ) {
        tryParseExpression(prop.initializer.expression, addImport);
      }
    }
  });
};

const handleImportWithinExpression = (
  node: ts.Node,
  addImport: (fw: FromWhat) => void,
): void => {
  let expression1: ts.Expression | null = null;
  if (node.kind === ts.SyntaxKind.CallExpression)
    expression1 = node as ts.Expression;
  else if (isWithExpression(node)) expression1 = node.expression;

  while (!!expression1) {
    if (!tryParseExpression(expression1, addImport)) {
      if (ts.isJsxElement(expression1) || ts.isJsxFragment(expression1)) {
        const jsxExpressions = findAllChildrenOfKind(
          expression1,
          ts.SyntaxKind.JsxExpression,
        );

        jsxExpressions.forEach((j) => {
          const jsxExpr = j as ts.JsxExpression;
          if (jsxExpr.expression) {
            tryParseExpression(jsxExpr.expression, addImport);
          }
        });
      }

      const selfClosingElements = findAllChildrenOfKind(
        expression1,
        ts.SyntaxKind.JsxSelfClosingElement,
      );

      selfClosingElements.forEach((elem) => {
        if (ts.isJsxSelfClosingElement(elem)) {
          handleImportWithJsxAttributes(elem.attributes, addImport);
        }
      });
    }

    if (isWithExpression(expression1)) {
      expression1 = expression1.expression;
    } else {
      break;
    }
  }
};

const unwrapAwaitAndParentheses = (expr: ts.Expression): ts.Expression => {
  while (ts.isAwaitExpression(expr) || ts.isParenthesizedExpression(expr)) {
    expr = expr.expression;
  }
  return expr;
};

const findScopeOfDeclaration = (decl: ts.VariableDeclaration): ts.Node => {
  let scope: ts.Node = decl.parent;
  while (
    !ts.isBlock(scope) &&
    !ts.isModuleBlock(scope) &&
    !ts.isSourceFile(scope)
  ) {
    scope = scope.parent;
  }
  return scope;
};

/* Handle a dynamic import assigned to a variable, where the variable is used in other statements.
 * Simplification: assume the variable name is unique within its scope.
 * example:
 * const A_imported = await import('./a');
 * console.log(A_imported.A);
 */
const addImportViaVariable = (
  decl: ts.VariableDeclaration,
  addImport: (fw: FromWhat) => void,
): void => {
  if (!ts.isIdentifier(decl.name) || !decl.initializer) {
    return;
  }

  const call = unwrapAwaitAndParentheses(decl.initializer);
  if (
    !ts.isCallExpression(call) ||
    call.expression.kind !== ts.SyntaxKind.ImportKeyword ||
    call.arguments.length === 0 ||
    !ts.isStringLiteralLike(call.arguments[0])
  ) {
    return;
  }

  const variableName = decl.name.text;
  const what: string[] = [];

  const findUsages = (node: ts.Node): void => {
    if (
      ts.isPropertyAccessExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === variableName
    ) {
      // example: promise.then(({ A }) => ...)
      if (
        node.name.text === 'then' &&
        ts.isCallExpression(node.parent) &&
        node.parent.expression === node
      ) {
        findLambdasWithDereferencing(node.parent).forEach((w) => what.push(w));
      } else {
        what.push(node.name.text);
      }
    }
    ts.forEachChild(node, findUsages);
  };
  findUsages(findScopeOfDeclaration(decl));

  if (what.length > 0) {
    addImport({
      from: getFromText(call.arguments[0].getText()),
      what,
    });
  }
};

export const addDynamicImports = (
  node: ts.Node,
  addImport: (fw: FromWhat) => void,
): void => {
  const addImportsInAnyExpression = (node: ts.Node): boolean => {
    if (isWithExpression(node)) {
      handleImportWithinExpression(node, addImport); // can be a ParenthesizedExpression with a JSX element inside it
    } else if (ts.isVariableDeclaration(node)) {
      addImportViaVariable(node, addImport);
    }

    return true;
  };

  // Recurse, since dynamic imports can occur at nested levels within the code
  recurseIntoChildren(node, addImportsInAnyExpression);
};
