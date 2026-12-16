import React from "react";

/**
 * Renderizador Markdown mínimo y seguro para respuestas del asistente.
 * Sin HTML inyectado: construye elementos React.
 * Soporta: párrafos, títulos (#..###), negrita, cursiva, código inline,
 * bloques de código, listas, tablas GFM, citas, reglas y enlaces http(s).
 */

const splitRow = (line: string): string[] =>
    line
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((cell) => cell.trim());

const isTableSeparator = (line: string): boolean =>
    line.includes("|") && /^\s*\|?[\s:\-|]+\|?\s*$/.test(line) && line.includes("-");

const INLINE_PATTERN =
    /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;

function parseInline(text: string, keyPrefix: string): React.ReactNode[] {
    const nodes: React.ReactNode[] = [];
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    INLINE_PATTERN.lastIndex = 0;

    while ((match = INLINE_PATTERN.exec(text)) !== null) {
        if (match.index > lastIndex) {
            nodes.push(text.slice(lastIndex, match.index));
        }
        const token = match[0];
        const key = `${keyPrefix}-${match.index}`;

        if (token.startsWith("**")) {
            nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>);
        } else if (token.startsWith("`")) {
            nodes.push(
                <code
                    key={key}
                    className="rounded bg-slate-200/70 px-1 py-0.5 font-mono text-[0.85em] dark:bg-slate-700/70"
                >
                    {token.slice(1, -1)}
                </code>,
            );
        } else if (token.startsWith("[")) {
            const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
            nodes.push(
                <a
                    key={key}
                    href={link?.[2] ?? "#"}
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2"
                >
                    {link?.[1] ?? token}
                </a>,
            );
        } else {
            nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
        }
        lastIndex = match.index + token.length;
    }

    if (lastIndex < text.length) {
        nodes.push(text.slice(lastIndex));
    }
    return nodes;
}

interface MarkdownProps {
    text: string;
}

export const Markdown: React.FC<MarkdownProps> = ({ text }) => {
    const lines = (text || "").replace(/\r\n/g, "\n").split("\n");
    const blocks: React.ReactNode[] = [];
    let i = 0;
    let key = 0;

    const startsBlock = (line: string, next?: string): boolean =>
        !line.trim() ||
        /^#{1,3}\s+/.test(line) ||
        line.trim().startsWith("```") ||
        /^\s*[-*]\s+/.test(line) ||
        /^\s*\d+\.\s+/.test(line) ||
        line.trim().startsWith(">") ||
        /^\s*---+\s*$/.test(line) ||
        (line.includes("|") && next !== undefined && isTableSeparator(next));

    while (i < lines.length) {
        const line = lines[i];

        if (!line.trim()) {
            i += 1;
            continue;
        }

        // Bloque de código
        if (line.trim().startsWith("```")) {
            const code: string[] = [];
            i += 1;
            while (i < lines.length && !lines[i].trim().startsWith("```")) {
                code.push(lines[i]);
                i += 1;
            }
            i += 1;
            blocks.push(
                <pre
                    key={key++}
                    className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100"
                >
                    <code>{code.join("\n")}</code>
                </pre>,
            );
            continue;
        }

        // Tabla GFM
        if (
            line.includes("|") &&
            i + 1 < lines.length &&
            isTableSeparator(lines[i + 1])
        ) {
            const header = splitRow(line);
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
                rows.push(splitRow(lines[i]));
                i += 1;
            }
            blocks.push(
                <div key={key++} className="overflow-x-auto">
                    <table className="w-full border-collapse text-xs">
                        <thead>
                            <tr>
                                {header.map((cell, index) => (
                                    <th
                                        key={index}
                                        className="border-b border-slate-300 px-2 py-1 text-left font-semibold dark:border-slate-600"
                                    >
                                        {parseInline(cell, `th-${index}`)}
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, rowIndex) => (
                                <tr key={rowIndex}>
                                    {header.map((_, cellIndex) => (
                                        <td
                                            key={cellIndex}
                                            className="border-b border-slate-200 px-2 py-1 align-top dark:border-slate-700"
                                        >
                                            {parseInline(
                                                row[cellIndex] ?? "",
                                                `td-${rowIndex}-${cellIndex}`,
                                            )}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>,
            );
            continue;
        }

        // Título
        const heading = /^(#{1,3})\s+(.*)$/.exec(line);
        if (heading) {
            const level = heading[1].length;
            const content = parseInline(heading[2], `h-${key}`);
            if (level === 1) {
                blocks.push(<h3 key={key++} className="text-base font-bold">{content}</h3>);
            } else if (level === 2) {
                blocks.push(<h4 key={key++} className="text-sm font-bold">{content}</h4>);
            } else {
                blocks.push(<h5 key={key++} className="text-sm font-semibold">{content}</h5>);
            }
            i += 1;
            continue;
        }

        // Regla horizontal
        if (/^\s*---+\s*$/.test(line)) {
            blocks.push(
                <hr key={key++} className="border-slate-200 dark:border-slate-700" />,
            );
            i += 1;
            continue;
        }

        // Cita
        if (line.trim().startsWith(">")) {
            const quote: string[] = [];
            while (i < lines.length && lines[i].trim().startsWith(">")) {
                quote.push(lines[i].trim().replace(/^>\s?/, ""));
                i += 1;
            }
            blocks.push(
                <blockquote
                    key={key++}
                    className="border-l-2 border-slate-300 pl-3 text-slate-500 dark:border-slate-600 dark:text-slate-400"
                >
                    {quote.map((entry, index) => (
                        <p key={index}>{parseInline(entry, `q-${index}`)}</p>
                    ))}
                </blockquote>,
            );
            continue;
        }

        // Lista con viñetas
        if (/^\s*[-*]\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
                i += 1;
            }
            blocks.push(
                <ul key={key++} className="list-disc space-y-1 pl-5">
                    {items.map((item, index) => (
                        <li key={index}>{parseInline(item, `ul-${index}`)}</li>
                    ))}
                </ul>,
            );
            continue;
        }

        // Lista numerada
        if (/^\s*\d+\.\s+/.test(line)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
                items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
                i += 1;
            }
            blocks.push(
                <ol key={key++} className="list-decimal space-y-1 pl-5">
                    {items.map((item, index) => (
                        <li key={index}>{parseInline(item, `ol-${index}`)}</li>
                    ))}
                </ol>,
            );
            continue;
        }

        // Párrafo (conserva saltos de línea simples)
        const paragraph: string[] = [];
        while (
            i < lines.length &&
            lines[i].trim() &&
            !startsBlock(lines[i], lines[i + 1])
        ) {
            paragraph.push(lines[i]);
            i += 1;
        }
        if (paragraph.length === 0) {
            // Línea que parecía bloque pero no lo era: consúmela como texto.
            paragraph.push(lines[i]);
            i += 1;
        }
        blocks.push(
            <p key={key++}>
                {paragraph.map((entry, index) => (
                    <React.Fragment key={index}>
                        {index > 0 && <br />}
                        {parseInline(entry, `p-${key}-${index}`)}
                    </React.Fragment>
                ))}
            </p>,
        );
    }

    return <div className="space-y-2">{blocks}</div>;
};

export default Markdown;
