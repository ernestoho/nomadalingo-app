import { useState } from 'react';
import { View } from 'react-native';
import { Flag, ShieldOff, UserX } from 'lucide-react-native';
import { Button, Input, Label, TextField } from 'heroui-native';

import { Action, Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import {
  useMemberSearch,
  useStaffAccess,
  useStaffActions,
  useStaffReports,
  useSuspendedMembers,
  type StaffReport,
} from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';
import {
  meetupErrorLabel,
  reportReasonLabel,
  reportStatusLabel,
} from '@/lib/labels';
import { eventDateLong } from '@/lib/time';

const DAY = 24 * 60 * 60 * 1000;

export default function StaffModerationScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const access = useStaffAccess();
  const reports = useStaffReports();
  const suspended = useSuspendedMembers();
  const { resolveReport, suspendMember } = useStaffActions();

  const open = (reports.data ?? []).filter(
    (report) => report.status === 'open' || report.status === 'reviewing',
  );
  const closed = (reports.data ?? []).filter(
    (report) => report.status === 'resolved' || report.status === 'dismissed',
  );

  const canModerate = access.data?.canModerate ?? false;

  return (
    <StaffPage
      title={es ? 'Miembros y moderación' : 'Members & moderation'}
      subtitle={
        es
          ? 'Reportes con su evidencia, estado de cuenta y suspensiones. Cada acción queda en el registro.'
          : 'Reports with their evidence, account status and suspensions. Every action is logged.'
      }
      refreshing={reports.isRefetching}
      onRefresh={() => {
        void reports.refetch();
        void suspended.refetch();
      }}
    >
      {!canModerate ? (
        <Panel>
          <Copy size={13} muted>
            {es
              ? 'Solo un moderador o un dueño puede ver los reportes y suspender cuentas.'
              : 'Only a moderator or an owner can see reports and suspend accounts.'}
          </Copy>
        </Panel>
      ) : (
        <>
          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Reportes abiertos' : 'Open reports'} />
            {reports.isLoading ? (
              <StateView loading message={es ? 'Cargando reportes…' : 'Loading reports…'} />
            ) : reports.error ? (
              <StateView
                error
                message={meetupErrorLabel(reports.error.message, language)}
                actionLabel={es ? 'Reintentar' : 'Retry'}
                onAction={() => void reports.refetch()}
              />
            ) : open.length === 0 ? (
              <StateView
                icon={Flag}
                message={
                  es
                    ? 'Nada abierto. Los reportes nuevos aparecen aquí con su evidencia.'
                    : 'Nothing open. New reports land here with their evidence.'
                }
              />
            ) : (
              <View style={{ gap: 10 }}>
                {open.map((report) => (
                  <ReportCard
                    key={report.id}
                    report={report}
                    onResolve={(status, notes) =>
                      resolveReport.mutate({ reportId: report.id, status, notes })
                    }
                    pending={resolveReport.isPending}
                  />
                ))}
              </View>
            )}
            {resolveReport.error ? (
              <Copy size={12.5} style={{ color: UI.danger }}>
                {meetupErrorLabel(resolveReport.error.message, language)}
              </Copy>
            ) : null}
          </View>

          <SuspendPanel
            pending={suspendMember.isPending}
            error={suspendMember.error ? meetupErrorLabel(suspendMember.error.message, language) : null}
            onSuspend={(userId, days, reason) =>
              suspendMember.mutate({
                userId,
                until: new Date(Date.now() + days * DAY).toISOString(),
                reason,
              })
            }
          />

          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Cuentas suspendidas' : 'Suspended accounts'} />
            {suspended.isLoading ? (
              <StateView loading message={es ? 'Cargando…' : 'Loading…'} />
            ) : (suspended.data ?? []).length === 0 ? (
              <Panel>
                <Copy size={13} muted>
                  {es ? 'Nadie está suspendido ahora mismo.' : 'Nobody is suspended right now.'}
                </Copy>
              </Panel>
            ) : (
              <View style={{ gap: 10 }}>
                {(suspended.data ?? []).map((member) => (
                  <View
                    key={member.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      padding: 16,
                      borderRadius: 16,
                      backgroundColor: UI.surface,
                      borderWidth: 1,
                      borderColor: UI.dangerSoft,
                    }}
                  >
                    <UserX size={18} color={UI.danger} strokeWidth={2} />
                    <View style={{ flex: 1, gap: 3 }}>
                      <Copy bold>{member.display_name}</Copy>
                      <Copy size={12.5} muted>
                        {es ? 'Hasta' : 'Until'}{' '}
                        {member.suspended_until
                          ? eventDateLong(new Date(member.suspended_until), language)
                          : '—'}
                        {member.suspension_reason ? ` · ${member.suspension_reason}` : ''}
                      </Copy>
                    </View>
                    <Button
                      size="sm"
                      variant="secondary"
                      isDisabled={suspendMember.isPending}
                      onPress={() =>
                        suspendMember.mutate({ userId: member.id, until: null, reason: '' })
                      }
                      style={{ minHeight: 44, borderRadius: 999 }}
                    >
                      <ShieldOff size={15} color={UI.ink} strokeWidth={2.2} />
                      <Button.Label style={{ fontSize: 12.5 }}>
                        {es ? 'Levantar' : 'Lift'}
                      </Button.Label>
                    </Button>
                  </View>
                ))}
              </View>
            )}
          </View>

          {closed.length > 0 ? (
            <View style={{ gap: 12 }}>
              <SectionHeading title={es ? 'Cerrados' : 'Closed'} />
              <View style={{ gap: 8 }}>
                {closed.slice(0, 10).map((report) => (
                  <View
                    key={report.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 10,
                      paddingHorizontal: 4,
                    }}
                  >
                    <Copy size={13} style={{ flex: 1 }} lines={1}>
                      {reportReasonLabel(report.reason, language)} · {report.reported_name ?? '—'}
                    </Copy>
                    <Copy size={12} muted>
                      {reportStatusLabel(report.status, language)}
                    </Copy>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </>
      )}
    </StaffPage>
  );
}

function SuspendPanel({
  pending,
  error,
  onSuspend,
}: {
  pending: boolean;
  error: string | null;
  onSuspend: (userId: string, days: number, reason: string) => void;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const [term, setTerm] = useState('');
  const [days, setDays] = useState(7);
  const [reason, setReason] = useState('');
  const [target, setTarget] = useState<{ id: string; name: string } | null>(null);
  const search = useMemberSearch(term);
  const results = (search.data ?? []).slice(0, 6);

  return (
    <View style={{ gap: 12 }}>
      <SectionHeading title={es ? 'Suspender una cuenta' : 'Suspend an account'} />
      <Panel>
        <Copy size={12.5} muted>
          {es
            ? 'Suspender impide reservar un lugar. La persona conserva su cuenta y puede escribirte.'
            : 'Suspending blocks reserving a seat. The person keeps their account and can still write to you.'}
        </Copy>
        <TextField>
          <Label>{es ? 'Buscar miembro' : 'Find a member'}</Label>
          <Input
            value={term}
            onChangeText={setTerm}
            placeholder={es ? 'Nombre' : 'Name'}
            autoCapitalize="none"
          />
        </TextField>

        {results.length > 0 ? (
          <View style={{ gap: 6 }}>
            {results.map((row) => (
              <Button
                key={row.id}
                size="sm"
                variant={target?.id === row.id ? 'primary' : 'secondary'}
                onPress={() => setTarget({ id: row.id, name: row.display_name })}
                style={{ minHeight: 44, borderRadius: 14 }}
              >
                <Button.Label style={{ fontSize: 13 }}>{row.display_name}</Button.Label>
              </Button>
            ))}
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {[7, 30].map((option) => (
            <Button
              key={option}
              size="sm"
              variant={days === option ? 'primary' : 'secondary'}
              onPress={() => setDays(option)}
              style={{ minHeight: 42, borderRadius: 999 }}
            >
              <Button.Label style={{ fontSize: 12.5 }}>
                {option} {es ? 'días' : 'days'}
              </Button.Label>
            </Button>
          ))}
        </View>

        <TextField>
          <Label>{es ? 'Motivo' : 'Reason'}</Label>
          <Input
            value={reason}
            onChangeText={setReason}
            placeholder={es ? 'Lo que viste' : 'What you saw'}
          />
        </TextField>

        {error ? (
          <Copy size={12.5} style={{ color: UI.danger }}>
            {error}
          </Copy>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            flexWrap: 'wrap',
            borderTopWidth: 1,
            borderTopColor: UI.border,
            paddingTop: 14,
          }}
        >
          <Copy size={13} muted style={{ flex: 1, minWidth: 180 }}>
            {target
              ? es
                ? `Vas a suspender a ${target.name} por ${days} días.`
                : `You are suspending ${target.name} for ${days} days.`
              : es
                ? 'Busca a la persona y elige cuántos días.'
                : 'Find the person and pick how many days.'}
          </Copy>
          <Action
            compact
            danger
            icon={UserX}
            // Not a full-width danger button: a red block that cannot be pressed
            // reads as the main action of the page.
            disabled={!target || pending}
            label={es ? 'Suspender' : 'Suspend'}
            onPress={() => {
              if (!target) return;
              onSuspend(target.id, days, reason.trim());
              setTarget(null);
              setTerm('');
              setReason('');
            }}
          />
        </View>
      </Panel>
    </View>
  );
}

function ReportCard({
  report,
  onResolve,
  pending,
}: {
  report: StaffReport;
  onResolve: (status: 'resolved' | 'dismissed', notes: string) => void;
  pending: boolean;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const [notes, setNotes] = useState('');

  return (
    <Panel>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Copy bold size={15}>
          {reportReasonLabel(report.reason, language)}
        </Copy>
        <StatusChip label={reportStatusLabel(report.status, language)} tone="draft" />
        <Copy size={12} muted>
          {eventDateLong(new Date(report.created_at), language)}
        </Copy>
      </View>
      <View style={{ gap: 3 }}>
        <Copy size={13}>
          {es ? 'Reportado' : 'Reported'}: {report.reported_name ?? '—'}
        </Copy>
        <Copy size={13} muted>
          {es ? 'Por' : 'By'}: {report.reporter_name}
        </Copy>
        {report.details ? (
          <Copy size={13} muted>
            “{report.details}”
          </Copy>
        ) : null}
      </View>
      <TextField>
        <Label>{es ? 'Notas internas (opcional)' : 'Internal notes (optional)'}</Label>
        <Input
          value={notes}
          onChangeText={setNotes}
          placeholder={es ? 'Qué revisaste' : 'What you checked'}
        />
      </TextField>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button
          size="sm"
          variant="secondary"
          isDisabled={pending}
          onPress={() => onResolve('resolved', notes.trim())}
          style={{ minHeight: 44, borderRadius: 999 }}
        >
          <Button.Label style={{ fontSize: 12.5 }}>{es ? 'Resolver' : 'Resolve'}</Button.Label>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          isDisabled={pending}
          onPress={() => onResolve('dismissed', notes.trim())}
          style={{ minHeight: 44, borderRadius: 999 }}
        >
          <Button.Label style={{ fontSize: 12.5 }}>{es ? 'Descartar' : 'Dismiss'}</Button.Label>
        </Button>
      </View>
    </Panel>
  );
}
