const fs = require("node:fs");
const path = require("node:path");

const FRONTEND = "apps/frontend/";

/**
 * The linted file's location: its absolute path with forward slashes, the
 * apps/frontend directory it sits in, and its path below that directory.
 * `null` for a file outside apps/frontend.
 */
function frontendFile(context) {
  const filename = context.filename.replaceAll("\\", "/");
  const index = filename.indexOf(FRONTEND);
  if (index === -1) return null;
  return {
    filename,
    root: filename.slice(0, index + FRONTEND.length - 1),
    relative: filename.slice(index + FRONTEND.length),
  };
}

const compositeDirCache = new Map();

/** Whether `dir` is a composite component folder: one holding an index.tsx. */
function isCompositeDir(dir) {
  if (!compositeDirCache.has(dir)) {
    compositeDirCache.set(dir, fs.existsSync(path.join(dir, "index.tsx")));
  }
  return compositeDirCache.get(dir);
}

/** Whether a declared name is a component's: PascalCase. */
const isComponentName = (name) =>
  typeof name === "string" && /^[A-Z]/.test(name);

/** A spec is judged by the name of the file it tests. */
const testedFileName = (basename) =>
  basename.replace(/\.(test|spec)(?=\.tsx?$)/, "");

module.exports = {
  frontendFile,
  isCompositeDir,
  isComponentName,
  testedFileName,
};
