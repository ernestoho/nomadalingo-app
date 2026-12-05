import { useState } from 'react';
import { View } from 'react-native';
import {
  Eye,
  EyeOff,
  Handshake,
  Pencil,
  Plus,
  Save,
  Ticket,
  Trash2,
  X,
} from 'lucide-react-native';
import { Input, Label, TextArea, TextField } from 'heroui-native';

import { Action, Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { ConfirmAction } from '@/components/ConfirmAction';
import { Metric, StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import {
  useStaffVenueActions,
  useStaffVenueDirectory,
  useVenueClaims,
  type StaffVenueRow,
  type VenueDraft,
  type VenueKind,
} from '@/lib/data/staff-venues';
import { useI18n } from '@/lib/i18n';
import { eventDateTime } from '@/lib/time';
import { BRAND_FONTS } from '@/lib/brand';

const KINDS: VenueKind[] = ['cowork', 'network', 'social'];

function kindLabel(kind: VenueKind, es: boolean) {
  if (kind === 'cowork') return es ? 'Coworking' : 'Coworking';
  if (kind === 'network') return es ? 'Networking' : 'Networking';
  return 'Social';
}

const EMPTY: VenueDraft = {
  name: '',
  area: '',
  address: '',
  kind: 'cowork',
  published: false,
  sponsored: false,
  perk_es: '',
  perk_en: '',
  terms_es: '',
  terms_en: '',
};

function draftFrom(row: StaffVenueRow): VenueDraft {
  return {
    id: row.id,
    name: row.name,
    area: row.area,
    address: row.address,
    kind: row.kind,
    published: row.published,
    sponsored: row.sponsored,
    perk_es: row.perk_es,
    perk_en: row.perk_en,
    terms_es: row.terms_es,
    terms_en: row.terms_en,
  };
}

export default function StaffVenuesScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const directory = useStaffVenueDirectory();
  const claims = useVenueClaims();
  const actions = useStaffVenueActions();

  const [draft, setDraft] = useState<VenueDraft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<StaffVenueRow | null>(null);
  const [code, setCode] = useState('');
  const [redeemed, setRedeemed] = useState<{
    venue_name: string;
    member_name: string;
    redeemed_at: string;
  } | null>(null);

  const rows = directory.data ?? [];
  const liveSponsors = rows.filter((row) => row.sponsored && row.published).length;
  const hidden = rows.filter((row) => !row.published).length;
  const openClaims = (claims.data ?? []).filter((row) => !row.redeemed_at).length;

  const submitRedeem = (value: string) => {
    setRedeemed(null);
    actions.redeem.mutate(value, {
      onSuccess: (result) => {
        setRedeemed(result);
        setCode('');
      },
    });
  };

  return (
    <StaffPage
      title={es ? 'Lugares y socios' : 'Venues & partners'}
      subtitle={
        es
          ? 'Publica un lugar cuando el acuerdo esté cerrado, conviértelo en socio con su oferta, y canjea el código que te muestra el miembro en recepción.'
          : 'Publish a venue once the agreement is settled, make it a partner with its offer, and redeem the code a member shows you at reception.'
      }
      action={
        <Action
          compact
          icon={Plus}
          label={es ? 'Nuevo lugar' : 'New venue'}
          onPress={() => setDraft({ ...EMPTY })}
        />
      }
      refreshing={directory.isRefetching || claims.isRefetching}
      onRefresh={() => {
        void directory.refetch();
        void claims.refetch();
      }}
    >
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
        <Metric
          label={es ? 'En el directorio' : 'In the directory'}
          value={String(rows.filter((row) => row.published).length)}
          hint={es ? `${rows.length} en total, contando borradores` : `${rows.length} total, drafts included`}
        />
        <Metric
          label={es ? 'Socios activos' : 'Live partners'}
          value={String(liveSponsors)}
          tone={liveSponsors > 0 ? 'good' : 'default'}
          hint={es ? 'Con oferta visible para miembros' : 'With an offer members can see'}
        />
        <Metric
          label={es ? 'Ocultos' : 'Hidden'}
          value={String(hidden)}
          tone={hidden > 0 ? 'attention' : 'default'}
          hint={es ? 'Solo el equipo los ve' : 'Team only'}
        />
        <Metric
          label={es ? 'Códigos sin canjear' : 'Codes not redeemed'}
          value={String(openClaims)}
          hint={es ? 'Generados por miembros' : 'Claimed by members'}
        />
      </View>

      {/* The redeem box is first because it is the only thing here that happens
          with a member standing in front of you. Everything else can wait. */}
      <View style={{ gap: 12 }}>
        <SectionHeading title={es ? 'Canjear un código' : 'Redeem a code'} />
        <Panel>
          <Copy size={13} muted>
            {es
              ? 'Pide el código de la oferta. El servidor decide: un código se canjea una sola vez, y solo mientras la oferta siga activa.'
              : 'Ask for the offer code. The server decides: a code redeems once, and only while the offer is still live.'}
          </Copy>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <TextField style={{ flex: 1, minWidth: 200 }}>
              <Label>{es ? 'Código del miembro' : "Member's code"}</Label>
              <Input
                value={code}
                onChangeText={(value) => {
                  setCode(value.toUpperCase());
                  setRedeemed(null);
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="A1B2-C3D4-E5F6"
                style={{
                  minHeight: 54,
                  borderRadius: 16,
                  fontFamily: BRAND_FONTS.bold,
                  letterSpacing: 1.5,
                }}
              />
            </TextField>
            <Action
              compact
              icon={Ticket}
              disabled={actions.redeem.isPending || code.trim().length === 0}
              label={
                actions.redeem.isPending
                  ? es
                    ? 'Comprobando…'
                    : 'Checking…'
                  : es
                    ? 'Canjear'
                    : 'Redeem'
              }
              onPress={() => submitRedeem(code)}
            />
          </View>

          {redeemed ? (
            <View
              style={{
                gap: 3,
                padding: 14,
                borderRadius: 16,
                backgroundColor: UI.tealLight,
              }}
            >
              <Copy bold size={14} style={{ color: UI.tealDarker }}>
                {es ? 'Canjeado' : 'Redeemed'} · {redeemed.venue_name}
              </Copy>
              <Copy size={13} style={{ color: UI.tealDarker }}>
                {redeemed.member_name} · {eventDateTime(new Date(redeemed.redeemed_at), language)}
              </Copy>
            </View>
          ) : null}

          {actions.redeem.error ? (
            <Copy size={13} style={{ color: UI.danger }}>
              {actions.redeem.error.message}
            </Copy>
          ) : null}
        </Panel>
      </View>

      {draft ? (
        <VenueEditor
          draft={draft}
          onChange={setDraft}
          onCancel={() => setDraft(null)}
          onSave={() => {
            actions.save.mutate(draft, { onSuccess: () => setDraft(null) });
          }}
          pending={actions.save.isPending}
          error={actions.save.error?.message ?? null}
        />
      ) : null}

      <View style={{ gap: 12 }}>
        <SectionHeading title={es ? 'El directorio' : 'The directory'} />

        {directory.isLoading ? (
          <StateView loading message={es ? 'Cargando los lugares…' : 'Loading the venues…'} />
        ) : directory.error ? (
          <StateView
            error
            message={directory.error.message}
            actionLabel={es ? 'Reintentar' : 'Retry'}
            onAction={() => void directory.refetch()}
          />
        ) : rows.length === 0 ? (
          <Panel>
            <Copy size={13} muted>
              {es
                ? 'Todavía no hay lugares. Crea el primero con “Nuevo lugar”.'
                : 'No venues yet. Create the first one with “New venue”.'}
            </Copy>
          </Panel>
        ) : (
          <View style={{ gap: 10 }}>
            {rows.map((row) => (
              <VenueRow
                key={row.id}
                row={row}
                es={es}
                busy={actions.setStatus.isPending}
                onEdit={() => setDraft(draftFrom(row))}
                onTogglePublished={() =>
                  actions.setStatus.mutate({ venueId: row.id, published: !row.published })
                }
                onToggleSponsored={() =>
                  actions.setStatus.mutate({ venueId: row.id, sponsored: !row.sponsored })
                }
                onDelete={() => setPendingDelete(row)}
              />
            ))}
          </View>
        )}

        {actions.setStatus.error ? (
          <Copy size={13} style={{ color: UI.danger }}>
            {actions.setStatus.error.message}
          </Copy>
        ) : null}
        {actions.remove.error ? (
          <Copy size={13} style={{ color: UI.danger }}>
            {actions.remove.error.message}
          </Copy>
        ) : null}
      </View>

      <View style={{ gap: 12 }}>
        <SectionHeading title={es ? 'Códigos de miembros' : 'Member codes'} />
        {claims.isLoading ? (
          <StateView loading message={es ? 'Cargando los códigos…' : 'Loading the codes…'} />
        ) : claims.error ? (
          <StateView
            error
            message={claims.error.message}
            actionLabel={es ? 'Reintentar' : 'Retry'}
            onAction={() => void claims.refetch()}
          />
        ) : (claims.data ?? []).length === 0 ? (
          <Panel>
            <Copy size={13} muted>
              {es
                ? 'Nadie ha reclamado una oferta todavía. Los códigos aparecen aquí en cuanto un miembro toca “Conseguir mi código”.'
                : 'Nobody has claimed an offer yet. Codes appear here the moment a member taps “Get my code”.'}
            </Copy>
          </Panel>
        ) : (
          <View style={{ gap: 8 }}>
            {(claims.data ?? []).map((row) => (
              <View
                key={row.id ?? row.code ?? ''}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                  flexWrap: 'wrap',
                  padding: 14,
                  borderRadius: 16,
                  backgroundColor: UI.surface,
                  borderWidth: 1,
                  borderColor: UI.border,
                }}
              >
                <Copy
                  bold
                  size={15}
                  style={{ fontVariant: ['tabular-nums'], letterSpacing: 1.2, minWidth: 150 }}
                >
                  {row.code}
                </Copy>
                <View style={{ flex: 1, minWidth: 160, gap: 2 }}>
                  <Copy bold size={13}>
                    {row.member_name}
                  </Copy>
                  <Copy size={12.5} muted>
                    {row.venue_name}
                  </Copy>
                </View>
                {row.redeemed_at ? (
                  <StatusChip
                    label={`${es ? 'Canjeado' : 'Redeemed'} · ${eventDateTime(
                      new Date(row.redeemed_at),
                      language,
                    )}`}
                    tone="live"
                  />
                ) : (
                  <>
                    <StatusChip label={es ? 'Pendiente' : 'Pending'} tone="draft" />
                    <Action
                      compact
                      secondary
                      icon={Ticket}
                      disabled={actions.redeem.isPending}
                      label={es ? 'Canjear' : 'Redeem'}
                      onPress={() => submitRedeem(row.code ?? '')}
                    />
                  </>
                )}
              </View>
            ))}
          </View>
        )}
      </View>

      <ConfirmAction
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        pending={actions.remove.isPending}
        title={es ? '¿Eliminar este lugar?' : 'Delete this venue?'}
        message={
          es
            ? `“${pendingDelete?.name ?? ''}” desaparece del directorio y los encuentros que lo usaban se quedan con el nombre escrito a mano. Los códigos ya reclamados para este lugar se pierden. Si solo quieres ocultarlo, usa “Ocultar”.`
            : `“${pendingDelete?.name ?? ''}” leaves the directory, and meetups that used it fall back to their free-text location. Codes already claimed for this venue are lost. If you only want it out of sight, use “Hide”.`
        }
        confirmLabel={es ? 'Sí, eliminar' : 'Yes, delete'}
        cancelLabel={es ? 'Mantenerlo' : 'Keep it'}
        onConfirm={() => {
          if (!pendingDelete) return;
          actions.remove.mutate(pendingDelete.id, {
            onSuccess: () => setPendingDelete(null),
          });
        }}
      />
    </StaffPage>
  );
}

function VenueRow({
  row,
  es,
  busy,
  onEdit,
  onTogglePublished,
  onToggleSponsored,
  onDelete,
}: {
  row: StaffVenueRow;
  es: boolean;
  busy: boolean;
  onEdit: () => void;
  onTogglePublished: () => void;
  onToggleSponsored: () => void;
  onDelete: () => void;
}) {
  const liveOffer = row.sponsored && row.published;
  return (
    <View
      style={{
        gap: 12,
        padding: 18,
        borderRadius: 16,
        backgroundColor: UI.surface,
        borderWidth: 1,
        borderColor: row.published ? UI.border : UI.gold,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 200, gap: 4 }}>
          <Copy bold size={17}>
            {row.name}
          </Copy>
          <Copy size={13} muted>
            {[row.area, row.address].filter((part) => part && part.trim()).join(' · ') ||
              (es ? 'Sin dirección' : 'No address')}
          </Copy>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <StatusChip label={kindLabel(row.kind, es)} />
          <StatusChip
            label={row.published ? (es ? 'Publicado' : 'Published') : es ? 'Oculto' : 'Hidden'}
            tone={row.published ? 'live' : 'draft'}
          />
          {row.sponsored ? (
            <StatusChip label={es ? 'Socio' : 'Partner'} tone="draft" />
          ) : null}
        </View>
      </View>

      {row.sponsored ? (
        <View
          style={{
            gap: 4,
            padding: 14,
            borderRadius: 16,
            backgroundColor: liveOffer ? UI.goldLight : UI.background,
          }}
        >
          <Copy size={12} bold style={{ letterSpacing: 0.5, textTransform: 'uppercase', color: '#8A5A19' }}>
            {es ? 'Oferta' : 'Offer'}
            {liveOffer ? '' : es ? ' · no visible' : ' · not visible'}
          </Copy>
          <Copy size={14} bold>
            {es ? row.perk_es : row.perk_en}
          </Copy>
          <Copy size={12.5} muted>
            {es ? row.terms_es : row.terms_en}
          </Copy>
          {!liveOffer ? (
            <Copy size={12} style={{ color: '#8A5A19' }}>
              {es
                ? 'Un socio oculto no muestra oferta: los miembros no ven el lugar ni el código.'
                : 'A hidden partner shows no offer: members see neither the venue nor the code.'}
            </Copy>
          ) : null}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Action
          compact
          secondary
          icon={row.published ? EyeOff : Eye}
          label={row.published ? (es ? 'Ocultar' : 'Hide') : es ? 'Publicar' : 'Publish'}
          onPress={onTogglePublished}
          disabled={busy}
        />
        <Action
          compact
          secondary
          icon={Handshake}
          label={
            row.sponsored ? (es ? 'Quitar socio' : 'Remove partner') : es ? 'Hacer socio' : 'Make partner'
          }
          onPress={onToggleSponsored}
          disabled={busy}
        />
        <Action compact ghost icon={Pencil} label={es ? 'Editar' : 'Edit'} onPress={onEdit} />
        <Action
          compact
          ghost
          danger
          icon={Trash2}
          label={es ? 'Eliminar' : 'Delete'}
          onPress={onDelete}
        />
      </View>
    </View>
  );
}

function VenueEditor({
  draft,
  onChange,
  onCancel,
  onSave,
  pending,
  error,
}: {
  draft: VenueDraft;
  onChange: (next: VenueDraft) => void;
  onCancel: () => void;
  onSave: () => void;
  pending: boolean;
  error: string | null;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const set = <K extends keyof VenueDraft>(key: K, value: VenueDraft[K]) =>
    onChange({ ...draft, [key]: value });

  // The database refuses a partner without both languages of the offer and the
  // terms. Saying so here is the difference between a rejected save and an
  // explanation of what is missing.
  const offerIncomplete =
    draft.sponsored &&
    [draft.perk_es, draft.perk_en, draft.terms_es, draft.terms_en].some(
      (value) => value.trim().length === 0,
    );

  return (
    <View style={{ gap: 12 }}>
      <SectionHeading
        title={
          draft.id
            ? es
              ? 'Editar lugar'
              : 'Edit venue'
            : es
              ? 'Nuevo lugar'
              : 'New venue'
        }
      />
      <Panel>
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          <TextField style={{ flex: 1, minWidth: 220 }}>
            <Label>{es ? 'Nombre' : 'Name'}</Label>
            <Input
              value={draft.name}
              onChangeText={(value) => set('name', value)}
              maxLength={80}
              style={{ minHeight: 54, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
            />
          </TextField>
          <TextField style={{ flex: 1, minWidth: 180 }}>
            <Label>{es ? 'Zona' : 'Area'}</Label>
            <Input
              value={draft.area}
              onChangeText={(value) => set('area', value)}
              placeholder="Bávaro"
              maxLength={60}
              style={{ minHeight: 54, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
            />
          </TextField>
        </View>

        <TextField>
          <Label>{es ? 'Dirección (opcional)' : 'Address (optional)'}</Label>
          <Input
            value={draft.address}
            onChangeText={(value) => set('address', value)}
            placeholder={es ? 'Avenida, referencia' : 'Avenue, landmark'}
            maxLength={160}
            style={{ minHeight: 54, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
          />
        </TextField>

        <View style={{ gap: 8 }}>
          <Copy size={12} bold muted style={{ letterSpacing: 0.4, textTransform: 'uppercase' }}>
            {es ? 'Categoría' : 'Category'}
          </Copy>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {KINDS.map((kind) => {
              const active = draft.kind === kind;
              return (
                <Action
                  key={kind}
                  compact
                  secondary={!active}
                  label={kindLabel(kind, es)}
                  onPress={() => set('kind', kind)}
                />
              );
            })}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Action
            compact
            secondary={!draft.published}
            icon={draft.published ? Eye : EyeOff}
            label={draft.published ? (es ? 'Publicado' : 'Published') : es ? 'Oculto' : 'Hidden'}
            onPress={() => set('published', !draft.published)}
          />
          <Action
            compact
            secondary={!draft.sponsored}
            icon={Handshake}
            label={draft.sponsored ? (es ? 'Socio' : 'Partner') : es ? 'Sin oferta' : 'No offer'}
            onPress={() => set('sponsored', !draft.sponsored)}
          />
        </View>

        {draft.sponsored ? (
          <View style={{ gap: 12 }}>
            <TextField>
              <Label>{es ? 'Oferta (español)' : 'Offer (Spanish)'}</Label>
              <Input
                value={draft.perk_es}
                onChangeText={(value) => set('perk_es', value)}
                placeholder="Un día de coworking gratis"
                maxLength={140}
                style={{ minHeight: 54, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
              />
            </TextField>
            <TextField>
              <Label>{es ? 'Oferta (inglés)' : 'Offer (English)'}</Label>
              <Input
                value={draft.perk_en}
                onChangeText={(value) => set('perk_en', value)}
                placeholder="A free coworking day"
                maxLength={140}
                style={{ minHeight: 54, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
              />
            </TextField>
            <TextField>
              <Label>{es ? 'Condiciones (español)' : 'Terms (Spanish)'}</Label>
              <TextArea
                value={draft.terms_es}
                onChangeText={(value) => set('terms_es', value)}
                placeholder="Un canje por miembro. Muestra el código en recepción."
                maxLength={280}
                style={{ minHeight: 96, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
              />
            </TextField>
            <TextField>
              <Label>{es ? 'Condiciones (inglés)' : 'Terms (English)'}</Label>
              <TextArea
                value={draft.terms_en}
                onChangeText={(value) => set('terms_en', value)}
                placeholder="One redemption per member. Show the code at reception."
                maxLength={280}
                style={{ minHeight: 96, borderRadius: 16, fontFamily: BRAND_FONTS.body }}
              />
            </TextField>
            {offerIncomplete ? (
              <Copy size={12.5} style={{ color: '#8A5A19' }}>
                {es
                  ? 'Un socio necesita la oferta y las condiciones en los dos idiomas antes de guardarse.'
                  : 'A partner needs the offer and the terms in both languages before it can be saved.'}
              </Copy>
            ) : null}
          </View>
        ) : null}

        {error ? (
          <Copy size={13} style={{ color: UI.danger }}>
            {error}
          </Copy>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Action
            compact
            icon={Save}
            disabled={pending || draft.name.trim().length === 0 || offerIncomplete}
            label={
              pending
                ? es
                  ? 'Guardando…'
                  : 'Saving…'
                : draft.id
                  ? es
                    ? 'Guardar cambios'
                    : 'Save changes'
                  : es
                    ? 'Crear lugar'
                    : 'Create venue'
            }
            onPress={onSave}
          />
          <Action compact ghost icon={X} label={es ? 'Cancelar' : 'Cancel'} onPress={onCancel} />
        </View>
      </Panel>
    </View>
  );
}
