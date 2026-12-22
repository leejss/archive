export {};

async function highlight(root: Element) {
  const snippets = root.querySelectorAll<HTMLPreElement>("pre[data-lang]");
  if (!snippets.length) return;
  const { createHighlighterCore } = await import("shiki/core");
  const { createJavaScriptRegexEngine } =
    await import("shiki/engine/javascript");
  const languages = {
    typescript: () => import("shiki/langs/typescript.mjs"),
    javascript: () => import("shiki/langs/javascript.mjs"),
    tsx: () => import("shiki/langs/tsx.mjs"),
    jsx: () => import("shiki/langs/jsx.mjs"),
    shell: () => import("shiki/langs/shellscript.mjs"),
    go: () => import("shiki/langs/go.mjs"),
    python: () => import("shiki/langs/python.mjs"),
    json: () => import("shiki/langs/json.mjs"),
    html: () => import("shiki/langs/html.mjs"),
    http: () => import("shiki/langs/http.mjs"),
    sql: () => import("shiki/langs/sql.mjs"),
  };
  const aliases: Record<string, string> = {
    js: "javascript",
    ts: "typescript",
    py: "python",
    sh: "shell",
    bash: "shell",
  };
  const language = (node: HTMLPreElement) => {
    const lang = node.dataset.lang || "text";
    return Object.hasOwn(aliases, lang) ? aliases[lang] : lang;
  };
  const needed = new Set(Array.from(snippets, language));
  const highlighter = await createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    themes: [
      import("shiki/themes/github-light.mjs"),
      import("shiki/themes/kanagawa-dragon.mjs"),
    ],
    langs: Object.entries(languages)
      .filter(([key]) => needed.has(key))
      .map(([, load]) => load()),
  });
  for (const snippet of snippets) {
    const lang = language(snippet);
    const html = highlighter.codeToHtml(snippet.textContent ?? "", {
      lang: highlighter.getLoadedLanguages().includes(lang) ? lang : "text",
      themes: { light: "github-light", dark: "kanagawa-dragon" },
    });
    snippet.outerHTML = html.replace(
      'class="shiki ',
      'class="astro-code shiki ',
    );
  }
}
const root = document.querySelector(".markdown-content");
if (root instanceof HTMLElement) {
  void highlight(root);
  if (root.textContent?.includes("$")) {
    const { default: renderMath } = await import("katex/contrib/auto-render");
    renderMath(root, {
      delimiters: [
        { left: "$$", right: "$$", display: true },
        { left: "$", right: "$", display: false },
      ],
      throwOnError: false,
      trust: false,
    });
  }
}
