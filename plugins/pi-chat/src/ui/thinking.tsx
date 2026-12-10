import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@constructive-io/ui/collapsible';
import { RiBrainLine, RiArrowDownSLine } from '@remixicon/react';

export function ThinkingBlock({ text }: { text: string }) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex w-fit items-center gap-2 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
        <RiBrainLine size={15} aria-hidden /> Thinking
        <RiArrowDownSLine
          size={14}
          aria-hidden
          className="transition-transform group-data-[panel-open]:rotate-180"
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="ml-3 mt-1 whitespace-pre-wrap border-l border-border pl-3 text-xs leading-relaxed text-muted-foreground">
        {text}
      </CollapsibleContent>
    </Collapsible>
  );
}
