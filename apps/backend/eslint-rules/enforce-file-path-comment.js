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
    const { filename } = context;

    if (!filename.includes("apps/backend")) return {};

    const match = filename.match(/apps\/backend\/(.*)/);
    if (!match) return {};
    const expectedPath = `apps/backend/${match[1]}`;

    // A path comment to correct rather than one to add above it: a full
    // `apps/backend/...` path, or one written from a top-level directory.
    const isPathComment = (text) =>
      ["apps/backend/", "modules/", "common/", "prisma/"].some((root) =>
        text.trim().startsWith(root),
      );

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
