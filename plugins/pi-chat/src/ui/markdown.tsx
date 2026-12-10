import Markdown from 'react-markdown';

export function StreamingMarkdown({ text }: { text: string }) {
  return (
    <div className="prose prose-sm dark:prose-invert max-w-none break-words prose-p:leading-relaxed prose-pre:bg-muted prose-pre:text-foreground">
      <Markdown skipHtml disallowedElements={['img']}>
        {text}
      </Markdown>
    </div>
  );
}
