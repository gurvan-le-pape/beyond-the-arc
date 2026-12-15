const { frontendFile } = require("./utils");

module.exports = {
  meta: {
    type: "suggestion",
    fixable: "code",
    docs: {
      description: "Enforce file path comment at the top of every file",
    },
    messages: {
      missingPathComment:
        "Missing file path comment. Expected: // {{ expectedPath }}",
      incorrectPathComment:
        "Incorrect file path comment. Expected: // {{ expectedPath }}, found: // {{ foundPath }}",
    },
  },
  create(context) {
    const file = frontendFile(context);
    if (!file) return {};
    const expectedPath = `apps/frontend/${file.relative}`;

    const isPathComment = (text) =>
      text.trim().startsWith("apps/frontend/") ||
      text.trim().startsWith("app/") ||
      text.trim().startsWith("features/") ||
      text.trim().startsWith("shared/") ||
      text.trim().startsWith("lib/");

    return {
      Program(node) {
        const comments = context.sourceCode.getAllComments();
        const firstComment = comments[0];
        const isFirst = firstComment?.loc.start.line === 1;

        if (!isFirst || !isPathComment(firstComment.value)) {
          context.report({
            node,
            messageId: "missingPathComment",
            data: { expectedPath },
            fix(fixer) {
              return fixer.insertTextBeforeRange(
                [0, 0],
                `// ${expectedPath}\n`,
              );
            },
          });
          return;
        }

        const foundPath = firstComment.value.trim();
        if (foundPath !== expectedPath) {
          context.report({
            node: firstComment,
            messageId: "incorrectPathComment",
            data: { expectedPath, foundPath },
            fix(fixer) {
              return fixer.replaceText(firstComment, `// ${expectedPath}`);
            },
          });
        }
      },
    };
  },
};
