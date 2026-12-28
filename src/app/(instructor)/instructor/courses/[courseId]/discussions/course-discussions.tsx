'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Message = { id: string; content: string; author: { fullName: string }; createdAt: string };
type Thread = Message & { title: string };
type ThreadDetail = Thread & { replies: Message[] };

export function CourseDiscussions({ courseId }: { courseId: string }) {
  const base = `/api/courses/${encodeURIComponent(courseId)}/discussions`;
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [thread, setThread] = useState<ThreadDetail | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [replyPage, setReplyPage] = useState(1);
  const [hasMoreReplies, setHasMoreReplies] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [reply, setReply] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [revision, setRevision] = useState(0);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    setError('');
    setThreads(null);
    setThread(null);
    const url = selected ? `${base}/${encodeURIComponent(selected)}?page=${replyPage}` : `${base}?page=${page}`;
    fetch(url, { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error('Request failed');
      const body = await response.json();
      if (!body.success || !body.data) throw new Error('Invalid response');
      if (!active) return;
      if (selected) {
        setThread(body.data);
        setHasMoreReplies(body.hasMore);
      } else {
        setThreads(body.data);
        setHasMore(body.hasMore);
      }
    }).catch(() => { if (active) setError('Unable to load discussions. Please try again.'); });
    return () => { active = false; };
  }, [base, selected, page, replyPage, revision]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch(selected ? `${base}/${encodeURIComponent(selected)}` : base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(selected ? { content: reply } : { title, content }),
      });
      if (!response.ok || !(await response.json()).success) throw new Error('Request failed');
      if (selected) {
        setReply('');
        setNotice(hasMoreReplies ? 'Reply posted. Continue to later pages to see it.' : 'Reply posted.');
      } else {
        setTitle('');
        setContent('');
        setPage(1);
      }
      refresh();
    } catch {
      setError('Unable to post. Please try again.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {selected && <button type="button" className="text-blue-700 underline" onClick={() => { setSelected(null); setReplyPage(1); setNotice(''); }}>Back to discussions</button>}
      {!threads && !thread && !error && <p>Loading discussions…</p>}
      {threads && !selected && (
        <div className="space-y-3">
          {threads.length === 0 && <p>No discussions yet.</p>}
          {threads.map((item) => (
            <button type="button" key={item.id} onClick={() => { setSelected(item.id); setReplyPage(1); }}
              className="block w-full text-left bg-white rounded-lg p-4 border">
              <strong>{item.title}</strong><span className="block text-sm">{item.author.fullName}</span>
            </button>
          ))}
          <div className="flex items-center gap-4">
            <button type="button" disabled={page === 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" disabled={!hasMore} onClick={() => setPage((value) => value + 1)}>Next</button>
          </div>
        </div>
      )}
      {thread && selected && (
        <div className="space-y-3">
          <h2 className="text-xl font-semibold">{thread.title}</h2>
          <div className="bg-white rounded-lg p-4 border"><strong>{thread.author.fullName}</strong><p className="whitespace-pre-wrap">{thread.content}</p></div>
          {thread.replies.map((item) => (
            <div key={item.id} className="bg-white rounded-lg p-4 border"><strong>{item.author.fullName}</strong><p className="whitespace-pre-wrap">{item.content}</p></div>
          ))}
          <div className="flex items-center gap-4">
            <button type="button" disabled={replyPage === 1} onClick={() => setReplyPage((value) => value - 1)}>Previous</button>
            <span>Page {replyPage}</span>
            <button type="button" disabled={!hasMoreReplies} onClick={() => setReplyPage((value) => value + 1)}>Next</button>
          </div>
        </div>
      )}
      {((selected && thread) || (!selected && threads)) && (
        <form onSubmit={submit} className="space-y-3 bg-white rounded-lg p-4 border">
          {!selected && (
            <label className="block">Title<input required maxLength={140} value={title} onChange={(event) => setTitle(event.target.value)} className="block w-full border rounded p-2" /></label>
          )}
          <label className="block">{selected ? 'Reply' : 'Message'}
            <textarea required maxLength={10000} value={selected ? reply : content} onChange={(event) => selected ? setReply(event.target.value) : setContent(event.target.value)} className="block w-full border rounded p-2" rows={4} />
          </label>
          <button type="submit" disabled={busy || (selected ? !reply.trim() : !title.trim() || !content.trim())}
            className="rounded bg-navy text-white px-4 py-2 disabled:opacity-50">{busy ? 'Posting…' : selected ? 'Post reply' : 'Post discussion'}</button>
        </form>
      )}
      {notice && <p>{notice}</p>}
      {error && <p role="alert" className="text-red-700">{error} <button type="button" onClick={refresh} className="underline">Retry</button></p>}
    </div>
  );
}
