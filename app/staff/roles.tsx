import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { ShieldCheck, UserPlus, UserMinus, Search, BarChart3 } from 'lucide-react-native';
import { Button, Input, Label, TextField } from 'heroui-native';

import { Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { ConfirmAction } from '@/components/ConfirmAction';
import { StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import {
  useMemberSearch,
  usePilotMetrics,
  useStaffAccess,
  useStaffActions,
  useStaffRoles,
  type PilotMetric,
  type StaffRole,
} from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { eventDateLong } from '@/lib/time';
import {
  STAFF_ROLES,
  formatLabel,
  languageLabel,
  meetupErrorLabel,
  staffRoleLabel,
} from '@/lib/labels';

/**
 * The pilot's own scoreboard. Every number here is computed by
 * `pilot_metrics()` on the server: the dashboard deliberately has no arithmetic
 * of its own, so two people looking at the same week cannot disagree.
 */

const WINDOWS = [
  { days: 30, es: 'Últimos 30 días', en: 'Last 30 days' },
  { days: 90, es: 'Últimos 90 días', en: 'Last 90 days' },
] as const;

function segmentLanguage(code: string, language: 'es' | 'en') {
  if (code === 'unspecified') return language === 'es' ? 'Sin idioma' : 'No language';
  return languageLabel(code, language);
}

function percent(numerator: number, denominator: number) {
  if (!denominator) return '—';
  return `${Math.round((numerator / denominator) * 100)}%`;
}

export default function StaffRolesScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const access = useStaffAccess();
  const staff = useStaffRoles();
  const [days, setDays] = useState<number>(90);
  // Reservations for next week are tomorrow's problem; this report answers
  // "how did the meetups that already happened do". The window ends at the
  // moment the screen opened, so the query key stays stable while it is read.
  const windowTo = useMemo(() => new Date(), []);
  const windowFrom = useMemo(
    () => new Date(windowTo.getTime() - days * 24 * 60 * 60 * 1000),
    [days, windowTo],
  );
  const metrics = usePilotMetrics(
    windowFrom.toISOString(),
    windowTo.toISOString(),
    Boolean(access.data?.isStaff),
  );
  const isOwner = access.data?.isOwner ?? false;

  // A member who came to a bilingual meetup is counted in both language
  // segments, so the segments are never added up into a single headline
  // number. The table is the report.
  const rows = useMemo<PilotMetric[]>(
    () =>
      (metrics.data ?? [])
        .slice()
        .sort((a, b) => a.format.localeCompare(b.format) || a.language.localeCompare(b.language)),
    [metrics.data],
  );

  return (
    <StaffPage
      title={es ? 'Roles y reportes' : 'Roles & reporting'}
      subtitle={
        es
          ? 'Quién puede hacer qué, y cómo va el piloto por formato e idioma.'
          : 'Who can do what, and how the pilot is doing by format and language.'
      }
      refreshing={metrics.isRefetching || staff.isRefetching}
      onRefresh={() => {
        void metrics.refetch();
        void staff.refetch();
      }}
    >
      <View style={{ gap: 12 }}>
        <SectionHeading title={es ? 'Reportes del piloto' : 'Pilot reporting'} />
        <Copy size={13} muted>
          {es
            ? 'Check-ins únicos es la métrica principal. Conversión mide quién reservó y llegó; repiten, quién volvió a otro encuentro.'
            : 'Unique check-ins is the primary metric. Conversion is who reserved and turned up; repeat is who came back to another meetup.'}
        </Copy>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {WINDOWS.map((option) => (
            <Button
              key={option.days}
              size="sm"
              variant={days === option.days ? 'primary' : 'secondary'}
              onPress={() => setDays(option.days)}
              style={{ minHeight: 40, borderRadius: 999 }}
            >
              <Button.Label style={{ fontSize: 13 }}>
                {es ? option.es : option.en}
              </Button.Label>
            </Button>
          ))}
          <Copy size={12.5} muted style={{ marginLeft: 4 }}>
            {`${eventDateLong(windowFrom, language)} – ${eventDateLong(windowTo, language)}`}
          </Copy>
        </View>

        {metrics.isLoading ? (
          <StateView loading message={es ? 'Calculando el piloto…' : 'Working out the pilot…'} />
        ) : metrics.error ? (
          <StateView
            error
            message={meetupErrorLabel(metrics.error.message, language)}
            actionLabel={es ? 'Reintentar' : 'Retry'}
            onAction={() => void metrics.refetch()}
          />
        ) : rows.length === 0 ? (
          <StateView
            icon={BarChart3}
            message={
              es
                ? 'Todavía no hay encuentros en esta ventana. Los números aparecen cuando se publican fechas y la gente reserva.'
                : 'No meetups in this window yet. Numbers appear once dates are published and people reserve.'
            }
          />
        ) : (
          <>
            <Copy size={12.5} muted>
              {es
                ? `${rows.length} segmentos con actividad. Cada uno se lee solo: sumarlos contaría dos veces a un miembro bilingüe.`
                : `${rows.length} segments with activity. Read each on its own: adding them up would count a bilingual member twice.`}
            </Copy>
            <MetricsTable rows={rows} language={language} />
          </>
        )}
      </View>

      <View style={{ gap: 12 }}>
        <SectionHeading title={es ? 'Equipo' : 'Team'} />
        {staff.isLoading ? (
          <StateView loading message={es ? 'Cargando roles…' : 'Loading roles…'} />
        ) : staff.error ? (
          <StateView
            error
            message={meetupErrorLabel(staff.error.message, language)}
            actionLabel={es ? 'Reintentar' : 'Retry'}
            onAction={() => void staff.refetch()}
          />
        ) : (
          <RolesSection roles={staff.data ?? []} isOwner={isOwner} />
        )}
      </View>
    </StaffPage>
  );
}

function MetricsTable({ rows, language }: { rows: PilotMetric[]; language: 'es' | 'en' }) {
  const es = language === 'es';
  const { width } = useWindowDimensions();
  const wide = width >= 900;

  if (!wide) {
    return (
      <View style={{ gap: 10 }}>
        {rows.map((row) => (
          <Panel key={`${row.format}-${row.language}`}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <Copy bold>{formatLabel(row.format, language)}</Copy>
              <StatusChip label={segmentLanguage(row.language, language)} />
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
              <Figure label={es ? 'Encuentros' : 'Meetups'} value={String(row.events)} />
              <Figure label={es ? 'Reservas' : 'Reservations'} value={String(row.rsvps)} />
              <Figure label={es ? 'Check-ins' : 'Check-ins'} value={String(row.checked_in)} />
              <Figure label={es ? 'Únicos' : 'Unique'} value={String(row.unique_members)} />
              <Figure
                label={es ? 'Conversión' : 'Conversion'}
                value={percent(row.converted, row.rsvps)}
              />
              <Figure
                label={es ? 'Repiten' : 'Repeat'}
                value={percent(row.repeat_members, row.unique_members)}
              />
              <Figure
                label={es ? 'Intros' : 'Intros'}
                value={String(row.introductions)}
              />
            </View>
          </Panel>
        ))}
      </View>
    );
  }

  return (
    <View
      style={{
        borderRadius: 22,
        borderWidth: 1,
        borderColor: UI.border,
        backgroundColor: UI.surface,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 12,
          paddingHorizontal: 16,
          backgroundColor: UI.background,
          borderBottomWidth: 1,
          borderBottomColor: UI.border,
        }}
      >
        <HeaderCell flex={2} label={es ? 'Formato' : 'Format'} />
        <HeaderCell flex={1.2} label={es ? 'Idioma' : 'Language'} />
        <HeaderCell label={es ? 'Encuentros' : 'Meetups'} numeric />
        <HeaderCell label={es ? 'Reservas' : 'Reservations'} numeric />
        <HeaderCell label={es ? 'Check-ins' : 'Check-ins'} numeric />
        <HeaderCell label={es ? 'Únicos' : 'Unique'} numeric />
        <HeaderCell label={es ? 'Conversión' : 'Conversion'} numeric />
        <HeaderCell label={es ? 'Repiten' : 'Repeat'} numeric />
        <HeaderCell label={es ? 'Intros' : 'Intros'} numeric />
      </View>
      {rows.map((row, index) => (
        <View
          key={`${row.format}-${row.language}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 13,
            paddingHorizontal: 16,
            borderTopWidth: index === 0 ? 0 : 1,
            borderTopColor: UI.border,
          }}
        >
          <View style={{ flex: 2 }}>
            <Copy bold size={13.5}>
              {formatLabel(row.format, language)}
            </Copy>
          </View>
          <View style={{ flex: 1.2 }}>
            <Copy size={13} muted>
              {segmentLanguage(row.language, language)}
            </Copy>
          </View>
          <NumberCell value={String(row.events)} />
          <NumberCell value={String(row.rsvps)} />
          <NumberCell value={String(row.checked_in)} strong />
          <NumberCell value={String(row.unique_members)} />
          <NumberCell value={percent(row.converted, row.rsvps)} />
          <NumberCell value={percent(row.repeat_members, row.unique_members)} />
          <NumberCell value={String(row.introductions)} />
        </View>
      ))}
      <View
        style={{
          paddingVertical: 10,
          paddingHorizontal: 16,
          borderTopWidth: 1,
          borderTopColor: UI.border,
          backgroundColor: UI.background,
        }}
      >
        <Copy size={11.5} muted>
          {es
            ? 'Intros = presentaciones aceptadas después del encuentro. Un miembro en dos idiomas cuenta en cada segmento.'
            : 'Intros = introductions accepted after the meetup. A member in two languages counts in each segment.'}
        </Copy>
      </View>
    </View>
  );
}

function HeaderCell({
  label,
  flex = 1,
  numeric = false,
}: {
  label: string;
  flex?: number;
  numeric?: boolean;
}) {
  return (
    <View style={{ flex }}>
      <Copy
        size={11}
        muted
        bold
        style={{
          textTransform: 'uppercase',
          letterSpacing: 0.4,
          textAlign: numeric ? 'right' : 'left',
        }}
      >
        {label}
      </Copy>
    </View>
  );
}

function NumberCell({ value, strong = false }: { value: string; strong?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Copy
        size={13.5}
        bold={strong}
        style={{ textAlign: 'right', fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Copy>
    </View>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2, minWidth: 74 }}>
      <Copy size={11} muted bold style={{ textTransform: 'uppercase', letterSpacing: 0.4 }}>
        {label}
      </Copy>
      <Copy bold size={16} style={{ fontVariant: ['tabular-nums'] }}>
        {value}
      </Copy>
    </View>
  );
}

function RolesSection({ roles, isOwner }: { roles: StaffRole[]; isOwner: boolean }) {
  const { language } = useI18n();
  const es = language === 'es';
  const { user } = useAuth();
  const { grantRole, revokeRole } = useStaffActions();
  const [term, setTerm] = useState('');
  const [role, setRole] = useState<StaffRole['role']>('host');
  const [revoking, setRevoking] = useState<{
    userId: string;
    name: string;
    role: StaffRole['role'];
  } | null>(null);
  const search = useMemberSearch(term);
  const pending = grantRole.isPending || revokeRole.isPending;

  const byMember = useMemo(() => {
    const map = new Map<string, { display_name: string; roles: StaffRole['role'][] }>();
    for (const row of roles) {
      const existing = map.get(row.user_id);
      if (existing) existing.roles.push(row.role);
      else map.set(row.user_id, { display_name: row.display_name, roles: [row.role] });
    }
    return [...map.entries()];
  }, [roles]);

  const nameOf = (userId: string, displayName: string) =>
    displayName.trim() ||
    (userId === user?.id ? (es ? 'Tú' : 'You') : es ? 'Sin nombre' : 'No name yet');

  const holders = new Set(byMember.map(([id]) => id));
  const results = (search.data ?? [])
    .filter((row) => !holders.has(row.id) || row.id === user?.id)
    .slice(0, 6);

  return (
    <>
      <Panel>
        {byMember.length === 0 ? (
          <Copy size={13} muted>
            {es ? 'Todavía no hay roles asignados.' : 'No roles assigned yet.'}
          </Copy>
        ) : (
          byMember.map(([userId, entry]) => (
            <View
              key={userId}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 10,
              }}
            >
              <ShieldCheck size={18} color={UI.tealDarker} strokeWidth={2} />
              <View style={{ flex: 1, gap: 4 }}>
                <Copy bold>
                  {nameOf(userId, entry.display_name)}
                  {userId === user?.id ? (es ? ' · tú' : ' · you') : ''}
                </Copy>
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  {entry.roles.map((memberRole) => (
                    <StatusChip
                      key={memberRole}
                      label={staffRoleLabel(memberRole, language)}
                      tone={memberRole === 'owner' ? 'live' : 'neutral'}
                    />
                  ))}
                </View>
              </View>
              {isOwner ? (
                <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                  {entry.roles.map((memberRole) => {
                    const blocked = pending || (userId === user?.id && memberRole === 'owner');
                    return (
                      <Button
                        key={memberRole}
                        size="sm"
                        variant="ghost"
                        isDisabled={blocked}
                        onPress={() =>
                          setRevoking({
                            userId,
                            name: nameOf(userId, entry.display_name),
                            role: memberRole,
                          })
                        }
                        style={{ minHeight: 40, borderRadius: 999 }}
                      >
                        <UserMinus size={14} color={blocked ? UI.muted : UI.danger} strokeWidth={2.2} />
                        <Button.Label style={{ fontSize: 12 }}>
                          {staffRoleLabel(memberRole, language)}
                        </Button.Label>
                      </Button>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ))
        )}
      </Panel>

      {isOwner ? (
        <Panel>
          <Copy bold>{es ? 'Dar un rol' : 'Grant a role'}</Copy>
          <Copy size={12.5} muted>
            {es
              ? 'Organizador puede crear y editar encuentros; anfitrión hace el check-in de su encuentro; moderador ve reportes y suspende cuentas.'
              : 'An organizer creates and edits meetups; a host runs check-in for their meetup; a moderator sees reports and suspends accounts.'}
          </Copy>

          <TextField>
            <Label>{es ? 'Buscar miembro' : 'Find a member'}</Label>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Search size={16} color={UI.muted} strokeWidth={2} />
              <Input
                value={term}
                onChangeText={setTerm}
                placeholder={es ? 'Nombre' : 'Name'}
                autoCapitalize="none"
                style={{ flex: 1 }}
              />
            </View>
          </TextField>

          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {STAFF_ROLES.filter((option) => option !== 'owner').map((option) => (
              <Button
                key={option}
                size="sm"
                variant={role === option ? 'primary' : 'secondary'}
                onPress={() => setRole(option)}
                style={{ minHeight: 40, borderRadius: 999 }}
              >
                <Button.Label style={{ fontSize: 12.5 }}>
                  {staffRoleLabel(option, language)}
                </Button.Label>
              </Button>
            ))}
          </View>

          <View style={{ gap: 8 }}>
            {results.map((row) => {
              const already = roles.some(
                (entry) => entry.user_id === row.id && entry.role === role,
              );
              return (
                <View
                  key={row.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 6,
                  }}
                >
                  <Copy bold style={{ flex: 1 }}>
                    {row.display_name}
                  </Copy>
                  <Button
                    size="sm"
                    variant="secondary"
                    isDisabled={already || pending}
                    onPress={() => grantRole.mutate({ userId: row.id, role })}
                    style={{ minHeight: 44, borderRadius: 999 }}
                  >
                    <UserPlus size={14} color={UI.tealDarker} strokeWidth={2.2} />
                    <Button.Label style={{ fontSize: 12.5 }}>
                      {already
                        ? es
                          ? 'Ya lo tiene'
                          : 'Already has it'
                        : staffRoleLabel(role, language)}
                    </Button.Label>
                  </Button>
                </View>
              );
            })}
            {term.trim().length >= 2 && results.length === 0 && !search.isLoading ? (
              <Copy size={12.5} muted>
                {es ? 'Sin coincidencias.' : 'No matches.'}
              </Copy>
            ) : null}
          </View>

          {grantRole.error || revokeRole.error ? (
            <Copy size={12.5} style={{ color: UI.danger }}>
              {meetupErrorLabel((grantRole.error ?? revokeRole.error)!.message, language)}
            </Copy>
          ) : null}
        </Panel>
      ) : (
        <Panel>
          <Copy size={13} muted>
            {es
              ? 'Solo un dueño puede cambiar roles. Si necesitas uno, pídeselo.'
              : 'Only an owner can change roles. If you need one, ask.'}
          </Copy>
        </Panel>
      )}

      <ConfirmAction
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        pending={revokeRole.isPending}
        title={es ? '¿Quitar este rol?' : 'Remove this role?'}
        message={
          revoking
            ? es
              ? `Quitarle ${staffRoleLabel(revoking.role, language)} a ${revoking.name} cambia lo que puede ver y hacer de inmediato.`
              : `Removing ${staffRoleLabel(revoking.role, language)} from ${revoking.name} changes what they can see and do right away.`
            : ''
        }
        confirmLabel={es ? 'Sí, quitarlo' : 'Yes, remove it'}
        cancelLabel={es ? 'Mantener' : 'Keep it'}
        onConfirm={() => {
          if (!revoking) return;
          revokeRole.mutate(
            { userId: revoking.userId, role: revoking.role },
            { onSuccess: () => setRevoking(null) },
          );
        }}
      />
    </>
  );
}
