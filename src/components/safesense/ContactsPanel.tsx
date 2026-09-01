import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

/** Normalizes Indian local numbers to +91 international format. */
function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("+")) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  // 11 digits with a leading 0 (e.g. 09876543210) -> +91 9876543210
  if (digits.length === 11 && digits.startsWith("0")) return `+91${digits.slice(1)}`;
  // bare 10-digit Indian mobile (e.g. 9876543210) -> +91 9876543210
  if (digits.length === 10) return `+91${digits}`;
  return trimmed;
}

const contactSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  phone: z
    .string()
    .trim()
    .transform(normalizePhone)
    .refine(
      (val) => /^\+91\d{10}$/.test(val) || /^\+[1-9]\d{7,14}$/.test(val),
      "Enter a 10-digit Indian number (e.g. 9876543210) or full international format (e.g. +919876543210)",
    ),
  relationship: z.string().trim().max(40).optional(),
});

export function ContactsPanel({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [relationship, setRelationship] = useState("");

  const contactsQuery = useQuery({
    queryKey: ["contacts", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("emergency_contacts")
        .select("id, name, phone, relationship, is_primary")
        .order("is_primary", { ascending: false })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  const addContact = useMutation({
    mutationFn: async () => {
      const parsed = contactSchema.parse({ name, phone, relationship });
      const isFirst = (contactsQuery.data?.length ?? 0) === 0;
      const { error } = await supabase.from("emergency_contacts").insert({
        user_id: userId,
        name: parsed.name,
        phone: parsed.phone,
        relationship: parsed.relationship || null,
        is_primary: isFirst,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setName("");
      setPhone("");
      setRelationship("");
      toast.success("Emergency contact saved");
      void queryClient.invalidateQueries({ queryKey: ["contacts", userId] });
    },
    onError: (error) => {
      toast.error(
        error instanceof z.ZodError
          ? (error.issues[0]?.message ?? "Invalid contact")
          : (error as Error).message,
      );
    },
  });

  const removeContact = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("emergency_contacts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Contact removed");
      void queryClient.invalidateQueries({ queryKey: ["contacts", userId] });
    },
  });

  const makePrimary = useMutation({
    mutationFn: async (id: string) => {
      const { error: clearError } = await supabase
        .from("emergency_contacts")
        .update({ is_primary: false })
        .eq("user_id", userId);
      if (clearError) throw clearError;
      const { error } = await supabase
        .from("emergency_contacts")
        .update({ is_primary: true })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Primary contact updated");
      void queryClient.invalidateQueries({ queryKey: ["contacts", userId] });
    },
  });

  const contacts = contactsQuery.data ?? [];

  return (
    <section className="panel p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <UserPlus className="h-5 w-5 text-primary" />
        Emergency contacts
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        The primary contact receives the SMS alert with your location.
      </p>

      <form
        className="mt-4 space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          addContact.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="c-name">Name</Label>
            <Input
              id="c-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
              placeholder="Jamie Doe"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="c-phone">Phone (Indian or international)</Label>
            <Input
              id="c-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              maxLength={20}
              required
              placeholder="9876543210 or +919876543210"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="c-rel">Relationship (optional)</Label>
          <Input
            id="c-rel"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            maxLength={40}
            placeholder="Sister"
          />
        </div>
        <Button type="submit" disabled={addContact.isPending} className="w-full sm:w-auto">
          {addContact.isPending ? "Saving…" : "Add contact"}
        </Button>
      </form>

      <ul className="mt-5 space-y-2">
        {contacts.length === 0 && (
          <li className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            No contacts yet. Add one before starting detection.
          </li>
        )}
        {contacts.map((contact) => (
          <li
            key={contact.id}
            className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/40 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {contact.name}
                {contact.is_primary && (
                  <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] text-primary">
                    Primary
                  </span>
                )}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {contact.phone}
                {contact.relationship ? ` · ${contact.relationship}` : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {!contact.is_primary && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Make ${contact.name} the primary contact`}
                  onClick={() => makePrimary.mutate(contact.id)}
                >
                  <Star className="h-4 w-4" />
                </Button>
              )}
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Remove ${contact.name}`}
                onClick={() => removeContact.mutate(contact.id)}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
