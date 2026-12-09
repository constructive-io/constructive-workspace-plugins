import { useId, type ComponentProps, type ReactNode } from 'react';
import { Alert, AlertDescription } from '@constructive-io/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@constructive-io/ui/card';
import { Input } from '@constructive-io/ui/input';
import { Label } from '@constructive-io/ui/label';
import { Spinner } from '@constructive-io/ui/spinner';
import { CircleAlert, type LucideIcon } from 'lucide-react';

export const primaryAction =
  'border-link bg-link hover:bg-link/90 dark:text-background';

export function PaneSurface({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full bg-muted/45 px-4 py-8 font-sans text-foreground sm:py-12">
      {children}
    </div>
  );
}

export function PaneIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-primary/15 bg-primary/10 text-link">
      <Icon className="size-5" aria-hidden="true" />
    </div>
  );
}

export function AuthCard({
  icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const titleId = useId();
  return (
    <PaneSurface>
      <section aria-labelledby={titleId} className="mx-auto max-w-md">
        <Card className="gap-6 rounded-2xl py-7 shadow-sm sm:[--card-pad:2rem]">
          <CardHeader className="justify-items-center gap-2 text-center">
            <PaneIcon icon={icon} />
            <p className="mt-2 text-xs font-semibold tracking-widest text-muted-foreground uppercase">
              Constructive
            </p>
            <CardTitle>
              <h2
                id={titleId}
                className="text-2xl font-semibold tracking-tight"
              >
                {title}
              </h2>
            </CardTitle>
            <CardDescription>{description}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-5">{children}</CardContent>
        </Card>
      </section>
    </PaneSurface>
  );
}

export function InputField({
  label,
  ...props
}: ComponentProps<typeof Input> & { label: string }) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        size="lg"
        className="[&_[data-slot=input]]:border-0 [&_[data-slot=input]]:py-0"
        {...props}
        id={id}
      />
    </div>
  );
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertDescription className="wrap-anywhere text-current">
        {children}
      </AlertDescription>
    </Alert>
  );
}

export function Pending({ children }: { children: ReactNode }) {
  return (
    <>
      <Spinner decorative />
      {children}
    </>
  );
}
