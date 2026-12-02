// ============================================================================
// REPOSITÓRIO: PESSOAS (MEMBROS DO CASAL + TERCEIROS SEM LOGIN: MÃE, PAI...)
// ============================================================================

import type { SupabaseClient } from '@supabase/supabase-js';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { normalizeText } from '@/lib/domain/rules';
import type { Person } from '@/types/finance';

export async function listPeopleRepo(
  householdId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Person[]> {
  const { data, error } = await client
    .from('people')
    .select('*')
    .eq('household_id', householdId)
    .order('is_external', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []) as Person[];
}

export async function createPersonRepo(
  input: {
    household_id: string;
    name: string;
    emoji: string;
    color: string;
    is_external?: boolean;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Person> {
  const { data, error } = await client
    .from('people')
    .insert({
      household_id: input.household_id,
      name: input.name.trim(),
      emoji: input.emoji.trim() || '👤',
      color: input.color || '#FFD8BE',
      is_external: input.is_external ?? true,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Person;
}

export async function updatePersonRepo(
  personId: string,
  updates: Partial<Pick<Person, 'name' | 'emoji' | 'color'>>,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Person> {
  const { data, error } = await client
    .from('people')
    .update(updates)
    .eq('id', personId)
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as Person;
}

export async function deletePersonRepo(
  personId: string,
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<void> {
  const { error } = await client.from('people').delete().eq('id', personId);
  if (error) throw new Error(error.message);
}

/**
 * Busca uma pessoa pelo nome (ignorando acentos) ou cria automaticamente como externa
 * quando mencionada pela primeira vez num comando de IA (ex: "Mãe", "Pai", "Irmão").
 */
export async function findOrCreatePersonByNameRepo(
  params: {
    householdId: string;
    rawName: string;
    existingPeople: Person[];
    currentUserPerson: Person | null;
  },
  client: SupabaseClient = createSupabaseBrowserClient()
): Promise<Person> {
  const normTarget = normalizeText(params.rawName);

  // Atalhos para o próprio usuário logado
  if (
    params.currentUserPerson &&
    ['eu', 'mim', 'meu', 'minha'].includes(normTarget)
  ) {
    return params.currentUserPerson;
  }

  const found = params.existingPeople.find(
    (p) =>
      normalizeText(p.name) === normTarget ||
      normalizeText(p.name).includes(normTarget) ||
      normTarget.includes(normalizeText(p.name))
  );

  if (found) return found;

  // Cria automaticamente como terceiro sem login (`is_external = true`)
  const prettyName =
    params.rawName.trim().charAt(0).toUpperCase() + params.rawName.trim().slice(1);
  const emoji = /mae|mãe/i.test(prettyName)
    ? '👩'
    : /pai/i.test(prettyName)
    ? '👨'
    : /irma|irmã|irmao|irmão/i.test(prettyName)
    ? '🧑'
    : '👤';

  const created = await createPersonRepo(
    {
      household_id: params.householdId,
      name: prettyName,
      emoji,
      color: '#FFD8BE',
      is_external: true,
    },
    client
  );

  params.existingPeople.push(created);
  return created;
}
