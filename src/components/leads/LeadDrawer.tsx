"use client";

import { useState } from "react";
import { X, ExternalLink, MessageCircle, Trash2, Contact, Target, IdCard } from "lucide-react";
import { LEAD_ENTITY_TYPES, LEAD_GENDERS, LEAD_ORIGINS, type LeadEditable, type LeadRow, originLabel } from "@/lib/leads";
import { createLead, updateLead, deleteLeads } from "@/app/lead-actions";
import { Avatar, StatusSelect, TagInput, formatPhone } from "./ui";

const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-brand/40 focus:border-brand";

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? "sm:col-span-2" : ""}`}>
      <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">{label}</span>
      {children}
    </label>
  );
}

type Draft = Required<Omit<LeadEditable, "seguidores">> & { seguidores: string };

function toDraft(l: LeadRow | null): Draft {
  return {
    nome: l?.nome ?? "",
    instagram: l?.instagram ?? "",
    whatsapp: l?.whatsapp ?? "",
    telefone: l?.telefone ?? "",
    email: l?.email ?? "",
    nicho: l?.nicho ?? "",
    subnicho: l?.subnicho ?? "",
    cidade: l?.cidade ?? "",
    uf: l?.uf ?? "",
    tags: l?.tags ?? [],
    seguidores: l?.seguidores?.toString() ?? "",
    bio: l?.bio ?? "",
    perfilUrl: l?.perfilUrl ?? "",
    site: l?.site ?? "",
    registro: l?.registro ?? "",
    status: l?.status ?? "novo",
    responsavel: l?.responsavel ?? "",
    observacoes: l?.observacoes ?? "",
    origem: l?.origem ?? "manual",
    origemPerfil: l?.origemPerfil ?? "",
    genero: l?.genero ?? "desconhecido",
    tipoEntidade: l?.tipoEntidade ?? "pessoal",
  };
}

export default function LeadDrawer({
  lead,
  onClose,
  onSaved,
  onDeleted,
  tagSuggestions,
  nichoSuggestions,
  responsavelSuggestions,
}: {
  lead: LeadRow | null; // null = novo lead
  onClose: () => void;
  onSaved: (l: LeadRow, isNew: boolean) => void;
  onDeleted: (id: string) => void;
  tagSuggestions: string[];
  nichoSuggestions: string[];
  responsavelSuggestions: string[];
}) {
  const [d, setD] = useState<Draft>(() => toDraft(lead));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }));

  async function save() {
    setSaving(true);
    setError(null);
    const payload: LeadEditable = {
      ...d,
      seguidores: d.seguidores === "" ? null : Number(d.seguidores),
    };
    const res = lead ? await updateLead(lead.id, payload) : await createLead({ ...payload, nome: d.nome });
    setSaving(false);
    if (res.success) onSaved(res.lead, !lead);
    else setError(res.message);
  }

  async function remove() {
    if (!lead) return;
    setSaving(true);
    const res = await deleteLeads([lead.id]);
    setSaving(false);
    if (res.success) onDeleted(lead.id);
    else setError(res.message ?? "Falha ao excluir.");
  }

  const wa = (d.whatsapp ?? "").replace(/\D/g, "");

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
      <button className="absolute inset-0 bg-slate-900/30 backdrop-blur-[1px]" onClick={onClose} aria-label="Fechar" />
      <div className="relative h-full w-full max-w-xl bg-white shadow-2xl flex flex-col">
        <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-4 sm:px-6 sm:py-5">
          <Avatar nome={d.nome || d.instagram || "?"} fotoUrl={lead?.fotoUrl ?? null} size={48} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-slate-900 truncate">{lead ? d.nome || "Lead" : "Novo lead"}</h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              {lead && <span>Origem: {originLabel(lead.origem)}</span>}
              {lead && <span>Entrou em {new Date(lead.createdAt).toLocaleDateString("pt-BR")}</span>}
              {d.instagram && (
                <a
                  href={`https://www.instagram.com/${d.instagram.replace(/^@/, "")}/`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-brand hover:underline"
                >
                  @{d.instagram.replace(/^@/, "")} <ExternalLink className="h-3 w-3" />
                </a>
              )}
              {wa && (
                <a
                  href={`https://wa.me/${wa}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-600 hover:underline"
                >
                  <MessageCircle className="h-3 w-3" /> {formatPhone(wa)}
                </a>
              )}
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Fechar">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5 sm:px-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Status">
              <StatusSelect value={d.status} onChange={(v) => set({ status: v })} />
            </Field>
            <Field label="Responsável">
              <input className={inputCls} list="drawer-resp" value={d.responsavel ?? ""} onChange={(e) => set({ responsavel: e.target.value })} placeholder="Ex.: Ana" />
              <datalist id="drawer-resp">
                {responsavelSuggestions.map((r) => (
                  <option key={r} value={r} />
                ))}
              </datalist>
            </Field>
            <Field label="Tags" wide>
              <TagInput value={d.tags} onChange={(v) => set({ tags: v })} suggestions={tagSuggestions} />
            </Field>
            <Field label="Observações" wide>
              <textarea className={`${inputCls} min-h-[88px]`} value={d.observacoes ?? ""} onChange={(e) => set({ observacoes: e.target.value })} placeholder="Histórico de contato, interesses, próximos passos…" />
            </Field>
          </div>

          <div>
            <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-brand-dark"><Contact className="size-4 text-brand" aria-hidden /> Contato</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nome" wide>
                <input className={inputCls} value={d.nome} onChange={(e) => set({ nome: e.target.value })} />
              </Field>
              <Field label="Username Instagram">
                <input className={inputCls} value={d.instagram ?? ""} onChange={(e) => set({ instagram: e.target.value })} placeholder="@usuario" />
              </Field>
              <Field label="WhatsApp">
                <input className={inputCls} value={d.whatsapp ?? ""} onChange={(e) => set({ whatsapp: e.target.value })} placeholder="(21) 99999-9999" />
              </Field>
              <Field label="E-mail">
                <input className={inputCls} type="email" value={d.email ?? ""} onChange={(e) => set({ email: e.target.value })} />
              </Field>
              <Field label="Telefone">
                <input className={inputCls} value={d.telefone ?? ""} onChange={(e) => set({ telefone: e.target.value })} />
              </Field>
            </div>
          </div>

          <div>
            <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-brand-dark"><Target className="size-4 text-brand" aria-hidden /> Segmentação</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Nicho">
                <input className={inputCls} list="drawer-nichos" value={d.nicho ?? ""} onChange={(e) => set({ nicho: e.target.value })} placeholder="Ex.: Beleza" />
                <datalist id="drawer-nichos">
                  {nichoSuggestions.map((n) => (
                    <option key={n} value={n} />
                  ))}
                </datalist>
              </Field>
              <Field label="Subnicho">
                <input className={inputCls} value={d.subnicho ?? ""} onChange={(e) => set({ subnicho: e.target.value })} placeholder="Ex.: Dermatologista" />
              </Field>
              <Field label="Cidade">
                <input className={inputCls} value={d.cidade ?? ""} onChange={(e) => set({ cidade: e.target.value })} />
              </Field>
              <Field label="UF">
                <input className={inputCls} maxLength={2} value={d.uf ?? ""} onChange={(e) => set({ uf: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Origem">
                <select className={inputCls} value={d.origem ?? "manual"} onChange={(e) => set({ origem: e.target.value })}>
                  {LEAD_ORIGINS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                  {d.origem && !LEAD_ORIGINS.some((o) => o.value === d.origem) && (
                    <option value={d.origem}>{originLabel(d.origem)}</option>
                  )}
                </select>
              </Field>
              <Field label="Gênero">
                <select className={inputCls} value={d.genero ?? "desconhecido"} onChange={(e) => set({ genero: e.target.value })}>
                  {LEAD_GENDERS.map((g) => (
                    <option key={g.value} value={g.value}>
                      {g.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tipo de entidade">
                <select className={inputCls} value={d.tipoEntidade ?? "pessoal"} onChange={(e) => set({ tipoEntidade: e.target.value })}>
                  {LEAD_ENTITY_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Registro (CRM etc.)">
                <input className={inputCls} value={d.registro ?? ""} onChange={(e) => set({ registro: e.target.value })} />
              </Field>
            </div>
          </div>

          <div>
            <h3 className="mb-3 flex items-center gap-2 text-xs font-bold text-brand-dark"><IdCard className="size-4 text-brand" aria-hidden /> Perfil</h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Seguidores">
                <input className={inputCls} type="number" min={0} value={d.seguidores} onChange={(e) => set({ seguidores: e.target.value })} />
              </Field>
              <Field label="Site">
                <input className={inputCls} value={d.site ?? ""} onChange={(e) => set({ site: e.target.value })} placeholder="https://" />
              </Field>
              <Field label="Link do perfil" wide>
                <input className={inputCls} value={d.perfilUrl ?? ""} onChange={(e) => set({ perfilUrl: e.target.value })} placeholder="https://" />
              </Field>
              <Field label="Bio" wide>
                <textarea className={`${inputCls} min-h-[72px]`} value={d.bio ?? ""} onChange={(e) => set({ bio: e.target.value })} />
              </Field>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3 sm:px-6 sm:py-4">
          {lead &&
            (confirmDelete ? (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-rose-700 font-medium">Excluir este lead?</span>
                <button onClick={remove} disabled={saving} className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700">
                  Excluir
                </button>
                <button onClick={() => setConfirmDelete(false)} className="text-xs font-semibold text-slate-500 hover:text-slate-800">
                  Cancelar
                </button>
              </div>
            ) : (
              <button onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-rose-600">
                <Trash2 className="h-3.5 w-3.5" /> Excluir
              </button>
            ))}
          {error && <p className="text-xs text-rose-600 flex-1 truncate" title={error}>{error}</p>}
          <div className="ml-auto flex items-center gap-2">
            <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
              Cancelar
            </button>
            <button
              onClick={save}
              disabled={saving || (!d.nome.trim() && !(d.instagram ?? "").trim())}
              className="rounded-lg bg-brand px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-brand-hover disabled:opacity-50"
            >
              {saving ? "Salvando…" : lead ? "Salvar" : "Criar lead"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
