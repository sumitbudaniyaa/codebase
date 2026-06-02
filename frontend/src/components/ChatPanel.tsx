import { useState, useRef, useEffect } from 'react';
import { MessageCircle, X, Send, Loader2, Bot, User } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useChat } from '../hooks/useRepos';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface Props {
  repoId: string;
  repoName: string;
}

export default function ChatPanel({ repoId, repoName }: Props) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { mutate: sendMessage, isPending } = useChat(repoId);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isPending]);

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 50);
  }, [open]);

  const submit = () => {
    const text = input.trim();
    if (!text || isPending) return;

    const userMsg: Message = { role: 'user', content: text };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');

    sendMessage(
      { message: text, history: messages },
      {
        onSuccess: (reply) => {
          setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
        },
        onError: (err: any) => {
          const isRateLimit = err?.response?.status === 429;
          setMessages((prev) => [
            ...prev,
            {
              role: 'assistant',
              content: isRateLimit
                ? 'Rate limit reached — Gemini is busy. Wait a minute and try again.'
                : 'Something went wrong. Please try again.',
            },
          ]);
        },
      },
    );
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <>
      {/* Floating toggle button */}
      <button
        onClick={() => setOpen((v) => !v)}
        className={`fixed bottom-6 right-6 z-50 w-12 h-12 rounded-full shadow-lg flex items-center justify-center transition-colors ${
          open ? 'bg-gray-700 text-white' : 'bg-blue-600 hover:bg-blue-500 text-white'
        }`}
        title={open ? 'Close chat' : 'Ask about this repo'}
      >
        {open ? <X className="w-5 h-5" /> : <MessageCircle className="w-5 h-5" />}
      </button>

      {/* Chat panel */}
      {open && (
        <div className="fixed bottom-20 right-6 z-50 w-[380px] h-[520px] bg-gray-950 border border-gray-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden">

          {/* Header */}
          <div className="px-4 py-3 border-b border-gray-800 shrink-0 flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
              <Bot className="w-3.5 h-3.5 text-blue-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-white">Ask about the codebase</p>
              <p className="text-[10px] text-gray-500 truncate">{repoName}</p>
            </div>
            {messages.length > 0 && (
              <button
                onClick={() => setMessages([])}
                className="text-[10px] text-gray-600 hover:text-gray-400 transition-colors"
              >
                Clear
              </button>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
            {messages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <Bot className="w-8 h-8 text-gray-700 mb-3" />
                <p className="text-xs text-gray-500">Ask anything about this repository.</p>
                <p className="text-[10px] text-gray-700 mt-1">
                  Try: "How does authentication work?" or "What does the AI service do?"
                </p>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className={`flex gap-2.5 ${msg.role === 'user' ? 'flex-row-reverse' : 'flex-row'}`}>
                <div className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center mt-0.5 ${
                  msg.role === 'user'
                    ? 'bg-blue-600/20 border border-blue-500/30'
                    : 'bg-gray-800 border border-gray-700'
                }`}>
                  {msg.role === 'user'
                    ? <User className="w-3 h-3 text-blue-400" />
                    : <Bot className="w-3 h-3 text-gray-400" />}
                </div>
                <div className={`flex-1 min-w-0 text-xs rounded-xl px-3 py-2.5 ${
                  msg.role === 'user'
                    ? 'bg-blue-600/15 border border-blue-500/20 text-blue-100 text-right'
                    : 'bg-gray-900 border border-gray-800 text-gray-300'
                }`}>
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    <div className="prose prose-invert prose-xs max-w-none [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0.5 [&_code]:text-blue-300 [&_code]:bg-gray-800 [&_code]:px-1 [&_code]:rounded [&_pre]:bg-gray-800 [&_pre]:p-2 [&_pre]:rounded [&_pre]:overflow-x-auto">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                    </div>
                  )}
                </div>
              </div>
            ))}

            {isPending && (
              <div className="flex gap-2.5">
                <div className="w-6 h-6 rounded-full bg-gray-800 border border-gray-700 shrink-0 flex items-center justify-center">
                  <Bot className="w-3 h-3 text-gray-400" />
                </div>
                <div className="bg-gray-900 border border-gray-800 rounded-xl px-3 py-2.5 flex items-center gap-2">
                  <Loader2 className="w-3 h-3 text-gray-500 animate-spin" />
                  <span className="text-xs text-gray-500">Thinking…</span>
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <div className="px-3 py-3 border-t border-gray-800 shrink-0">
            <div className="flex items-end gap-2 bg-gray-900 border border-gray-800 rounded-xl px-3 py-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKey}
                placeholder="Ask a question… (Enter to send)"
                rows={1}
                disabled={isPending}
                className="flex-1 bg-transparent text-xs text-gray-200 placeholder-gray-600 resize-none outline-none max-h-28 leading-relaxed disabled:opacity-50"
                style={{ overflowY: input.split('\n').length > 3 ? 'auto' : 'hidden' }}
              />
              <button
                onClick={submit}
                disabled={!input.trim() || isPending}
                className="shrink-0 w-6 h-6 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
              >
                <Send className="w-3 h-3 text-white" />
              </button>
            </div>
            <p className="text-[10px] text-gray-700 mt-1.5 text-center">Powered by Gemini · grounded in repo docs</p>
          </div>
        </div>
      )}
    </>
  );
}
