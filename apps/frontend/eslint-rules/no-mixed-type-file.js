const { frontendFile } = require("./utils");

module.exports = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Files in features/*/types/ are either purely generated-API aliases or purely hand-written view types, never both (docs/frontend-conventions.md)",
    },
    messages: {
      mixedTypeFile:
        "This file imports the generated API types, so it may only contain type aliases. Move hand-written declarations to a separate view-type file.",
    },
  },
  create(context) {
    const file = frontendFile(context);
    if (!file || !/^features\/.*\/types\/[^/]+\.ts$/.test(file.relative)) {
      return {};
    }

    let importsGenerated = false;
    const handWrittenNodes = [];

    return {
      ImportDeclaration(node) {
        if (node.source.value.includes("api.generated")) {
          importsGenerated = true;
        }
      },
      "TSInterfaceDeclaration, TSEnumDeclaration, ClassDeclaration, FunctionDeclaration, VariableDeclaration"(
        node,
      ) {
        handWrittenNodes.push(node);
      },
      "Program:exit"() {
        if (!importsGenerated) return;
        for (const node of handWrittenNodes) {
          context.report({ node, messageId: "mixedTypeFile" });
        }
      },
    };
  },
};
