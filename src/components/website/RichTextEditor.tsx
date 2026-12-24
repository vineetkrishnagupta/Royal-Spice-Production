import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Code2,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Underline
} from 'lucide-react';
import { MediaPickerModal } from './MediaPickerModal';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  minHeightClass?: string;
  placeholder?: string;
}

export function RichTextEditor({
  value,
  onChange,
  minHeightClass = 'min-h-[260px]',
  placeholder = 'Write formatted content here...'
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [sourceMode, setSourceMode] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    if (!sourceMode && editorRef.current && editorRef.current.innerHTML !== value) {
      editorRef.current.innerHTML = value || '';
    }
  }, [value, sourceMode]);

  const exec = (command: string, arg?: string) => {
    if (sourceMode) return;
    editorRef.current?.focus();
    document.execCommand(command, false, arg);
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML);
    }
  };

  const insertLink = () => {
    const url = window.prompt('Enter destination URL (e.g. https://... or /pricing):');
    if (!url) return;
    exec('createLink', url.trim());
  };

  return (
    <div className="rounded-xl border border-slate-300 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-2.5 py-2 border-b border-slate-200 bg-slate-50/80">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('formatBlock', '<h2>')}
            title="Heading 2"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('formatBlock', '<h3>')}
            title="Heading 3"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <Heading3 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('formatBlock', '<p>')}
            title="Paragraph"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <Pilcrow className="w-4 h-4" />
          </button>
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('bold')}
            title="Bold"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('italic')}
            title="Italic"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('underline')}
            title="Underline"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <Underline className="w-4 h-4" />
          </button>
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('insertUnorderedList')}
            title="Bullet List"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('insertOrderedList')}
            title="Numbered List"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => exec('formatBlock', '<blockquote>')}
            title="Blockquote"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <Quote className="w-4 h-4" />
          </button>
          <span className="w-px h-5 bg-slate-200 mx-0.5" />
          <button
            type="button"
            disabled={sourceMode}
            onClick={insertLink}
            title="Insert Link"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <LinkIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={sourceMode}
            onClick={() => setPickerOpen(true)}
            title="Insert Image from Media Library"
            className="p-1.5 rounded-lg text-slate-700 hover:bg-slate-200/70 disabled:opacity-40"
          >
            <ImageIcon className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => setSourceMode((prev) => !prev)}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
            sourceMode
              ? 'bg-orange-600 text-white'
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span>{sourceMode ? 'Visual Mode' : 'HTML Source'}</span>
        </button>
      </div>

      {sourceMode ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          rows={12}
          placeholder={placeholder}
          className={`w-full p-3.5 font-mono text-xs text-slate-800 focus:outline-none ${minHeightClass}`}
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          data-placeholder={placeholder}
          onInput={(e) => onChange((e.currentTarget as HTMLDivElement).innerHTML)}
          className={`p-4 text-sm text-slate-800 leading-relaxed focus:outline-none prose prose-sm max-w-none [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mt-4 [&_h2]:mb-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mt-3 [&_h3]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:border-l-4 [&_blockquote]:border-orange-500 [&_blockquote]:pl-3 [&_blockquote]:italic [&_a]:text-orange-600 [&_a]:underline overflow-y-auto max-h-[420px] ${minHeightClass}`}
        />
      )}

      <MediaPickerModal
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        folder="articles"
        title="Insert Image into Content"
        onSelect={({ url, alt }) => {
          const safeAlt = alt.replace(/"/g, '&quot;');
          exec('insertHTML', `<img src="${url}" alt="${safeAlt}" class="rounded-xl my-3 max-w-full" />`);
        }}
      />
    </div>
  );
}
