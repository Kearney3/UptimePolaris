import { useApiErrorMessage } from '@/api/useApiErrorMessage';
import { Drawer, Modal } from '@/components/ui/MotionOverlays';
import { Segmented } from '@/components/ui/Segmented';
import { toast } from '@/components/ui/toast';
import type { AgentLatencyTarget, AgentLatencyTargetInput, LatencyProtocol } from '@/types/agent-telemetry';
import {
  Button,
  Checkbox,
  DrawerBody,
  DrawerContent,
  DrawerFooter,
  DrawerHeader,
  Input,
  ModalBody,
  ModalContent,
  ModalFooter,
  ModalHeader,
  Switch,
} from '@heroui/react';
import { Activity, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import useSWR from 'swr';
import { useTranslations } from 'use-intl';
import { latencyTargetsApi } from './api';
import type { FleetAgent } from './types';

interface LatencyPreset {
  key: string;
  name: string;
  protocol: LatencyProtocol;
  host: string;
  port: number | null;
}

const INTERNATIONAL_PRESETS: readonly LatencyPreset[] = [
  { key: 'cf-dns', name: 'Cloudflare DNS', protocol: 'tcp', host: '1.1.1.1', port: 443 },
  { key: 'google-dns', name: 'Google DNS', protocol: 'tcp', host: '8.8.8.8', port: 443 },
  { key: 'github', name: 'GitHub', protocol: 'tcp', host: 'github.com', port: 443 },
  { key: 'cf-icmp', name: 'Cloudflare ICMP', protocol: 'icmp', host: '1.1.1.1', port: null },
];

function emptyDraft(sortOrder: number): AgentLatencyTargetInput {
  return {
    name: '',
    protocol: 'tcp',
    host: '',
    port: 443,
    interval_seconds: 60,
    timeout_ms: 5000,
    agent_ids: [],
    is_public: true,
    enabled: true,
    sort_order: sortOrder,
  };
}

export function AgentLatencyTargetsSection({ agents }: { agents: FleetAgent[] }) {
  const t = useTranslations('admin.agents');
  const adminT = useTranslations('admin');
  const apiErrorMessage = useApiErrorMessage();

  const { data, error, isLoading, mutate } = useSWR<AgentLatencyTarget[]>(
    'admin:agent-latency-targets',
    () => latencyTargetsApi.list(),
    { revalidateOnFocus: false },
  );
  const targets = useMemo(
    () => [...(data ?? [])].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
    [data],
  );

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<AgentLatencyTarget | null>(null);
  const [draft, setDraft] = useState<AgentLatencyTargetInput>(() => emptyDraft(10));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AgentLatencyTarget | null>(null);

  const agentNameById = useMemo(() => new Map(agents.map((a) => [a.id, a.name])), [agents]);

  const openCreate = (preset?: LatencyPreset) => {
    const nextOrder = targets.length ? Math.max(...targets.map((item) => item.sort_order)) + 10 : 10;
    setEditing(null);
    setFormError('');
    setDraft(
      preset
        ? {
            ...emptyDraft(nextOrder),
            name: preset.name,
            protocol: preset.protocol,
            host: preset.host,
            port: preset.port,
          }
        : emptyDraft(nextOrder),
    );
    setDrawerOpen(true);
  };

  const openEdit = (target: AgentLatencyTarget) => {
    setEditing(target);
    setFormError('');
    setDraft({
      name: target.name,
      protocol: target.protocol,
      host: target.host,
      port: target.port,
      interval_seconds: target.interval_seconds,
      timeout_ms: target.timeout_ms,
      agent_ids: [...(target.agent_ids ?? [])],
      is_public: target.is_public,
      enabled: target.enabled,
      sort_order: target.sort_order,
    });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    const name = draft.name.trim();
    const host = draft.host.trim();
    if (!name || !host) {
      setFormError(t('latencyTargetRequired'));
      return;
    }
    const payload: AgentLatencyTargetInput = {
      ...draft,
      name,
      host,
      port: draft.protocol === 'tcp' ? (draft.port && draft.port > 0 ? Math.min(65535, Math.round(draft.port)) : 443) : null,
      interval_seconds: Math.max(10, Math.round(draft.interval_seconds || 60)),
      timeout_ms: Math.min(60000, Math.max(500, Math.round(draft.timeout_ms || 5000))),
      sort_order: Math.round(draft.sort_order || 0),
    };
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await latencyTargetsApi.update(editing.id, payload);
      } else {
        await latencyTargetsApi.create(payload);
      }
      await mutate();
      toast.success(t('latencyTargetSaved'));
      setDrawerOpen(false);
    } catch (e) {
      setFormError(apiErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const quickToggle = async (target: AgentLatencyTarget, patch: Partial<AgentLatencyTargetInput>) => {
    setBusyId(target.id);
    try {
      await latencyTargetsApi.update(target.id, patch);
      await mutate();
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setBusyId(pendingDelete.id);
    try {
      await latencyTargetsApi.remove(pendingDelete.id);
      await mutate();
      toast.success(t('latencyTargetDeleted'));
      setPendingDelete(null);
    } catch (e) {
      toast.error(apiErrorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  const allAgentsScope = draft.agent_ids.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="polaris-card flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--polaris-ink)]">
              <Activity size={15} className="text-[var(--polaris-ink-4)]" />
              {t('latencyTargetsTitle')}
            </h2>
            <p className="mt-0.5 text-tiny text-default-500">{t('latencyTargetsDesc')}</p>
          </div>
          <Button color="primary" size="sm" startContent={<Plus size={14} />} onPress={() => openCreate()}>
            {t('latencyTargetAdd')}
          </Button>
        </div>

        {/* International quick presets / 国际化快捷预设 */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--polaris-line-soft)] pt-3">
          <span className="mr-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--polaris-ink-3)]">
            <Sparkles size={12} />
            {t('latencyPresetsLabel')}
          </span>
          {INTERNATIONAL_PRESETS.map((preset) => (
            <Button
              key={preset.key}
              size="sm"
              variant="flat"
              className="h-7 px-2.5 text-[11.5px]"
              onPress={() => openCreate(preset)}
            >
              {preset.name} ({preset.host}{preset.port ? `:${preset.port}` : ''})
            </Button>
          ))}
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-xl border border-danger/20 bg-danger/[0.06] px-4 py-3 text-small text-danger-600">
          {apiErrorMessage(error)}
        </div>
      ) : null}

      {isLoading && targets.length === 0 ? (
        <div className="polaris-card p-6 text-center text-small text-default-500">{t('loading')}</div>
      ) : targets.length === 0 ? (
        <div className="polaris-card flex flex-col items-center justify-center gap-2 p-10 text-center">
          <p className="text-small font-medium text-[var(--polaris-ink)]">{t('latencyTargetsEmpty')}</p>
          <p className="text-tiny text-default-500">{t('latencyTargetsEmptyHint')}</p>
        </div>
      ) : (
        <div className="polaris-card overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-[13px]">
            <thead className="border-b border-[var(--polaris-line)] bg-[var(--polaris-well)] text-[11.5px] text-[var(--polaris-ink-3)]">
              <tr>
                <th className="px-4 py-2.5 font-medium">{t('latencyColTarget')}</th>
                <th className="px-3 py-2.5 font-medium">{t('latencyColSchedule')}</th>
                <th className="px-3 py-2.5 font-medium">{t('latencyColScope')}</th>
                <th className="px-3 py-2.5 font-medium">{t('latencyColPublic')}</th>
                <th className="px-3 py-2.5 font-medium">{t('latencyColEnabled')}</th>
                <th className="px-4 py-2.5 text-right font-medium">{adminT('col.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--polaris-line-soft)]">
              {targets.map((target) => {
                const busy = busyId === target.id;
                const scopeText = target.agent_ids.length === 0
                  ? t('latencyScopeAll')
                  : target.agent_ids.length <= 2
                    ? target.agent_ids.map((id) => agentNameById.get(id) ?? id).join(', ')
                    : t('latencyScopeSelected', { count: target.agent_ids.length });
                return (
                  <tr key={target.id} className="hover:bg-[var(--polaris-hover)]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-[var(--polaris-active)] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[var(--polaris-ink-2)]">
                          {target.protocol}
                        </span>
                        <span className="font-medium text-[var(--polaris-ink)]">{target.name}</span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11.5px] text-[var(--polaris-ink-3)]">
                        {target.host}{target.protocol === 'tcp' && target.port ? `:${target.port}` : ''}
                      </p>
                    </td>
                    <td className="polaris-num px-3 py-3 text-[12px] text-[var(--polaris-ink-2)]">
                      {target.interval_seconds}s · {target.timeout_ms}ms
                    </td>
                    <td className="px-3 py-3 text-[12px] text-[var(--polaris-ink-2)]">{scopeText}</td>
                    <td className="px-3 py-3">
                      <Switch
                        size="sm"
                        aria-label={t('latencyColPublic')}
                        isSelected={target.is_public}
                        isDisabled={busy}
                        onValueChange={(is_public) => void quickToggle(target, { is_public })}
                      />
                    </td>
                    <td className="px-3 py-3">
                      <Switch
                        size="sm"
                        aria-label={t('latencyColEnabled')}
                        isSelected={target.enabled}
                        isDisabled={busy}
                        onValueChange={(enabled) => void quickToggle(target, { enabled })}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button isIconOnly size="sm" variant="light" aria-label={adminT('action.edit')} isDisabled={busy} onPress={() => openEdit(target)}>
                          <Pencil size={14} />
                        </Button>
                        <Button isIconOnly size="sm" variant="light" color="danger" aria-label={adminT('action.delete')} isDisabled={busy} onPress={() => setPendingDelete(target)}>
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Drawer */}
      <Drawer isOpen={drawerOpen} onClose={() => !saving && setDrawerOpen(false)} placement="right" size="md" scrollBehavior="inside">
        <DrawerContent className="bg-[var(--polaris-canvas)]">
          <DrawerHeader className="border-b border-[var(--polaris-line)] bg-[var(--polaris-card)]">
            {editing ? t('latencyTargetEdit') : t('latencyTargetAdd')}
          </DrawerHeader>
          <DrawerBody className="gap-4 py-5">
            <Input
              label={t('latencyFieldName')}
              variant="bordered"
              value={draft.name}
              onValueChange={(name) => setDraft((d) => ({ ...d, name }))}
              isRequired
              isDisabled={saving}
            />

            <div className="flex flex-col gap-1.5">
              <span className="text-tiny font-medium text-default-600">{t('latencyFieldProtocol')}</span>
              <Segmented<LatencyProtocol>
                value={draft.protocol}
                onChange={(protocol) =>
                  setDraft((d) => ({
                    ...d,
                    protocol,
                    port: protocol === 'tcp' ? (d.port ?? 443) : null,
                  }))
                }
                label={t('latencyFieldProtocol')}
                options={[
                  { value: 'tcp', label: 'TCP' },
                  { value: 'icmp', label: 'ICMP' },
                ]}
                className="self-start"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_7rem]">
              <Input
                label={t('latencyFieldHost')}
                placeholder="1.1.1.1"
                variant="bordered"
                value={draft.host}
                onValueChange={(host) => setDraft((d) => ({ ...d, host }))}
                isRequired
                isDisabled={saving}
              />
              {draft.protocol === 'tcp' ? (
                <Input
                  type="number"
                  label={t('latencyFieldPort')}
                  variant="bordered"
                  min={1}
                  max={65535}
                  value={draft.port != null ? String(draft.port) : '443'}
                  onValueChange={(v) => setDraft((d) => ({ ...d, port: Number(v) || 443 }))}
                  isDisabled={saving}
                />
              ) : null}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input
                type="number"
                label={t('latencyFieldInterval')}
                variant="bordered"
                min={10}
                value={String(draft.interval_seconds)}
                onValueChange={(v) => setDraft((d) => ({ ...d, interval_seconds: Number(v) || 60 }))}
                isDisabled={saving}
              />
              <Input
                type="number"
                label={t('latencyFieldTimeout')}
                variant="bordered"
                min={500}
                max={60000}
                value={String(draft.timeout_ms)}
                onValueChange={(v) => setDraft((d) => ({ ...d, timeout_ms: Number(v) || 5000 }))}
                isDisabled={saving}
              />
              <Input
                type="number"
                label={t('latencyFieldSortOrder')}
                variant="bordered"
                value={String(draft.sort_order)}
                onValueChange={(v) => setDraft((d) => ({ ...d, sort_order: Number(v) || 0 }))}
                isDisabled={saving}
              />
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <Switch size="sm" isSelected={draft.enabled} onValueChange={(enabled) => setDraft((d) => ({ ...d, enabled }))} isDisabled={saving}>
                {t('latencyColEnabled')}
              </Switch>
              <Switch size="sm" isSelected={draft.is_public} onValueChange={(is_public) => setDraft((d) => ({ ...d, is_public }))} isDisabled={saving}>
                {t('latencyColPublic')}
              </Switch>
            </div>

            {/* Agent scope selector / 生效 Agent 范围 */}
            <div className="polaris-well flex flex-col gap-2.5 rounded-xl p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-small font-medium">{t('latencyColScope')}</span>
                <Switch
                  size="sm"
                  isSelected={allAgentsScope}
                  onValueChange={(all) => setDraft((d) => ({ ...d, agent_ids: all ? [] : agents.slice(0, 1).map((a) => a.id) }))}
                  isDisabled={saving}
                >
                  {t('latencyScopeAll')}
                </Switch>
              </div>
              {!allAgentsScope ? (
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {agents.map((agent) => {
                    const checked = draft.agent_ids.includes(agent.id);
                    return (
                      <Checkbox
                        key={agent.id}
                        size="sm"
                        isSelected={checked}
                        isDisabled={saving}
                        onValueChange={(on) =>
                          setDraft((d) => ({
                            ...d,
                            agent_ids: on
                              ? [...d.agent_ids, agent.id]
                              : d.agent_ids.filter((id) => id !== agent.id),
                          }))
                        }
                      >
                        <span className="truncate text-[12.5px]">{agent.name}</span>
                      </Checkbox>
                    );
                  })}
                </div>
              ) : null}
            </div>

            {formError ? <p role="alert" className="text-small text-danger">{formError}</p> : null}
          </DrawerBody>
          <DrawerFooter className="border-t border-[var(--polaris-line)] bg-[var(--polaris-card)]">
            <Button variant="light" onPress={() => setDrawerOpen(false)} isDisabled={saving}>{t('cancel')}</Button>
            <Button color="primary" isLoading={saving} onPress={() => void handleSave()}>{adminT('action.save')}</Button>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* Delete confirmation modal */}
      <Modal isOpen={pendingDelete !== null} onClose={() => setPendingDelete(null)}>
        <ModalContent>
          <ModalHeader>{t('latencyDeleteTitle')}</ModalHeader>
          <ModalBody>
            <p className="text-small text-default-600">
              {pendingDelete ? t('latencyDeleteConfirm', { name: pendingDelete.name }) : ''}
            </p>
          </ModalBody>
          <ModalFooter>
            <Button variant="light" onPress={() => setPendingDelete(null)}>{t('cancel')}</Button>
            <Button color="danger" isLoading={busyId !== null} onPress={() => void confirmDelete()}>{adminT('action.delete')}</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </div>
  );
}
