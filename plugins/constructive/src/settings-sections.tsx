import { Button } from '@constructive-io/ui/button';
import {
  SectionHeading,
  SettingsGroup,
  SettingsRow,
} from '@constructive-workspace/chrome/settings';
import type { SettingsSectionProps } from '@constructive-workspace/core';
import { ArrowUpRight, Globe, UserCircle2 } from 'lucide-react';

import { useConstructive } from './use-constructive.ts';

function openPaneFromSettings(
  store: SettingsSectionProps['store'],
  kind: string
) {
  if (store.getState().overlay.length > 0) {
    store.run('workspace.dismiss');
  }
  store.run('workspace.open', { kind });
}

export function ConstructiveAccountSettings({ store }: SettingsSectionProps) {
  const { client, apis, sessions } = useConstructive(store);
  const authApis = apis.filter((api) => api.kind === 'auth');

  return (
    <div className="space-y-6">
      <SectionHeading
        title="Account"
        description="Sign in to a Constructive auth API or manage active sessions."
        action={
          <Button
            variant="secondary"
            size="sm"
            className="rounded-lg"
            onClick={() => openPaneFromSettings(store, 'constructive.account')}
          >
            Open Account pane
            <ArrowUpRight className="size-3.5" />
          </Button>
        }
      />
      <SettingsGroup title="Active sessions" divided>
        {sessions.length > 0 ? (
          sessions.map((session) => (
            <SettingsRow
              key={session.api}
              icon={UserCircle2}
              title={session.email ?? session.userId}
              description={`API: ${session.api}`}
            >
              <Button
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={() => {
                  void client.signOut(session.api);
                }}
              >
                Sign out
              </Button>
            </SettingsRow>
          ))
        ) : (
          <SettingsRow
            icon={UserCircle2}
            title="Not signed in"
            description={
              authApis.length > 0
                ? `${authApis.length} auth ${authApis.length === 1 ? 'API' : 'APIs'} available.`
                : 'Add an auth API in APIs settings to sign in.'
            }
          />
        )}
      </SettingsGroup>
    </div>
  );
}

export function ConstructiveApisSettings({ store }: SettingsSectionProps) {
  const { apis } = useConstructive(store);

  return (
    <div className="space-y-6">
      <SectionHeading
        title="APIs"
        description="Named GraphQL endpoints configured for this workspace."
        action={
          <Button
            variant="secondary"
            size="sm"
            className="rounded-lg"
            onClick={() => openPaneFromSettings(store, 'constructive.apis')}
          >
            Manage APIs
            <ArrowUpRight className="size-3.5" />
          </Button>
        }
      />
      <SettingsGroup title="Configured endpoints" divided>
        {apis.length > 0 ? (
          apis.map((api) => (
            <SettingsRow
              key={api.name}
              icon={Globe}
              title={api.name}
              description={api.url}
            >
              {api.kind === 'auth' && (
                <span className="rounded-md bg-primary/12 px-2 py-0.5 text-[11px] font-medium text-primary">
                  Auth
                </span>
              )}
            </SettingsRow>
          ))
        ) : (
          <SettingsRow
            icon={Globe}
            title="No APIs configured"
            description="Open the APIs pane to register a GraphQL endpoint."
          />
        )}
      </SettingsGroup>
    </div>
  );
}
