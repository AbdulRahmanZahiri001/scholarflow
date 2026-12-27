'use client'

import 'katex/dist/katex.min.css'
import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import Markdown, { type Components } from 'react-markdown'
import rehypeKatex from 'rehype-katex'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import { cn } from '@/lib/utils'

function CodeBlock({ language, code }: { language?: string; code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="my-3 overflow-hidden rounded-xl border border-slate-700 bg-slate-950 text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-xs text-white/60">
        <span>{language ?? 'text'}</span>
        <button
          type="button"
          className="flex items-center gap-1 rounded px-1.5 py-1 hover:text-white"
          onClick={() => {
            void navigator.clipboard.writeText(code).then(() => {
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            })
          }}
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}{copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[13px] leading-relaxed text-white/90"><code>{code}</code></pre>
    </div>
  )
}

const components: Components = {
  // Pictures from an answer could send private text to another site through their address
  img: ({ alt }) => <span className="text-slate-500">{alt}</span>,
  a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-emerald-700 underline underline-offset-2">{children}</a>,
  pre: ({ children }) => <>{children}</>,
  code: ({ className, children }) => {
    const code = String(children ?? '')
    const language = /language-([\w+#-]+)/.exec(className ?? '')?.[1]
    if (!language && !code.includes('\n')) return <code className="rounded bg-slate-100 px-1.5 py-0.5 text-[0.9em] text-slate-800">{code}</code>
    return <CodeBlock language={language} code={code.replace(/\n$/, '')} />
  },
  table: ({ children }) => <div className="my-3 overflow-x-auto rounded-lg border border-slate-200"><table className="w-full text-left text-[13px]">{children}</table></div>,
  th: ({ children }) => <th className="border-b border-slate-200 bg-slate-50 px-3 py-2 font-semibold text-slate-800">{children}</th>,
  td: ({ children }) => <td className="border-b border-slate-100 px-3 py-2 align-top">{children}</td>,
  h1: ({ children }) => <h3 className="mb-1 mt-4 text-base font-bold text-slate-900 first:mt-0">{children}</h3>,
  h2: ({ children }) => <h3 className="mb-1 mt-4 text-base font-bold text-slate-900 first:mt-0">{children}</h3>,
  h3: ({ children }) => <h4 className="mb-1 mt-3 text-sm font-bold text-slate-900 first:mt-0">{children}</h4>,
  p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0">{children}</p>,
  ul: ({ children }) => <ul className="my-2 list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({ children, start }) => <ol start={start} className="my-2 list-decimal space-y-1 pl-5">{children}</ol>,
  blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-emerald-300 pl-3 text-slate-600">{children}</blockquote>,
  hr: () => <hr className="my-4 border-slate-200" />,
  strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
}

/** The model writes \( \) and \[ \]; code must keep them as they are. */
function prepareMath(text: string): string {
  return text.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/).map((part, index) => index % 2 ? part : part
    .replace(/\\\[([\s\S]+?)\\\]/g, (_, math: string) => `\n$$\n${math.trim()}\n$$\n`)
    .replace(/\\\((.+?)\\\)/g, (_, math: string) => `$$${math.trim()}$$`)).join('')
}

export default function Answer({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn('min-w-0 max-w-full break-words text-slate-800 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-1', className)}>
      <Markdown
        // A lone dollar sign is money, not math
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: false }]]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, trust: false, maxExpand: 200 }]]}
        components={components}
      >
        {prepareMath(text)}
      </Markdown>
    </div>
  )
}
