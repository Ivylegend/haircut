import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Marked, type Tokens } from "marked";
import type { Metadata } from "next";
import { CoinGeckoCredit } from "@/components/CoinGeckoCredit";
import doc from "@/components/Doc.module.css";
import table from "@/components/Table.module.css";
import s from "./methodology.module.css";

export const metadata: Metadata = { title: "Methodology" };

const REPO = "https://github.com/Ivylegend/haircut/blob/main/";

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * docs/METHODOLOGY.md is the single source: this page renders it at build time. Links into the repo
 * become GitHub links, h2s get ids for the contents list, and tables pick up the site's table style.
 */
function load(): { html: string; headings: { id: string; text: string }[]; title: string } {
  const md = readFileSync(join(process.cwd(), "..", "docs", "METHODOLOGY.md"), "utf8");
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth, text }: Tokens.Heading) {
        const inner = this.parser.parseInline(tokens);
        return depth === 2 ? `<h2 id="${slug(text)}">${inner}</h2>\n` : `<h${depth}>${inner}</h${depth}>\n`;
      },
      link({ href, tokens }: Tokens.Link) {
        const inner = this.parser.parseInline(tokens);
        const url = href.startsWith("../") ? REPO + href.slice(3) : href;
        return `<a href="${url}">${inner}</a>`;
      },
    },
  });
  const tokens = marked.lexer(md);
  const h1 = tokens.find((t): t is Tokens.Heading => t.type === "heading" && t.depth === 1);
  const body = tokens.filter((t) => t !== h1);
  const headings = body
    .filter((t): t is Tokens.Heading => t.type === "heading" && t.depth === 2)
    .map((h) => ({ id: slug(h.text), text: h.text }));
  const html = (marked.parser(body) as string)
    .replaceAll("<table>", `<div class="${table.wrap}"><table class="${table.table}">`)
    .replaceAll("</table>", "</table></div>");
  return { html, headings, title: h1?.text ?? "Methodology" };
}

export default function MethodologyPage() {
  const { html, headings, title } = load();
  return (
    <div className={doc.doc}>
      <div className={doc.grid}>
        <article className={doc.main}>
          <h1>{title}</h1>
          <div className={s.prose} dangerouslySetInnerHTML={{ __html: html }} />
          <CoinGeckoCredit onchain className={s.credit} />
        </article>
        <aside className={doc.aside} aria-label="Contents">
          <nav className={s.toc}>
            <p className={s.tocTitle}>Contents</p>
            <ul>
              {headings.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`}>{h.text}</a>
                </li>
              ))}
            </ul>
            <p className={s.source}>
              Source: <a href={`${REPO}docs/METHODOLOGY.md`}>docs/METHODOLOGY.md</a>
            </p>
          </nav>
        </aside>
      </div>
    </div>
  );
}
