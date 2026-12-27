import { useState } from "react";
import { Check, ShieldCheck, X } from "lucide-react";
import { ALLERGENS, CITIES, DIETS, type Allergen, type City, type DemoAccount, type Diet, type UserProfile } from "../types";

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  user: UserProfile;
  accounts: DemoAccount[];
  onSwitchAccount: (acc: DemoAccount) => void;
  onSavePreferences: (payload: {
    city: City;
    diet: Diet;
    allergies: Allergen[];
    avoidTraces: boolean;
  }) => Promise<void>;
}

export function ProfileModal({
  open,
  onClose,
  user,
  accounts,
  onSwitchAccount,
  onSavePreferences,
}: ProfileModalProps) {
  const [city, setCity] = useState<City>(user.city);
  const [diet, setDiet] = useState<Diet>(user.diet);
  const [allergies, setAllergies] = useState<Allergen[]>(user.allergies);
  const [avoidTraces, setAvoidTraces] = useState<boolean>(user.avoidTraces);
  const [saving, setSaving] = useState(false);

  if (!open) return null;

  const toggleAllergen = (a: Allergen) => {
    setAllergies((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSavePreferences({ city, diet, allergies, avoidTraces });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-3xl border border-white/15 bg-[#22221f] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#ff7a00]" />
            <h2 className="font-display font-bold text-[18px] text-white">
              Account & Safety Guardrails
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#9b9890] hover:text-white p-1 rounded-lg cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Switch demo users */}
          <div className="space-y-2">
            <label className="text-[11px] uppercase tracking-wider font-semibold text-[#9b9890]">
              Switch Authenticated User (Per-User MCP Token)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {accounts.map((acc) => {
                const active = acc.email === user.email;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => {
                      onSwitchAccount(acc);
                      setCity(acc.city);
                      setDiet(acc.diet);
                      setAllergies(acc.allergies);
                    }}
                    className={`text-left rounded-2xl border p-3 transition-all cursor-pointer ${
                      active
                        ? "border-[#ff7a00] bg-[#ff7a00]/15"
                        : "border-white/10 bg-[#181816] hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[13px] text-white">
                        {acc.name.split(" ")[0]}
                      </span>
                      {active && <Check className="h-3.5 w-3.5 text-[#ff7a00]" />}
                    </div>
                    <p className="text-[11px] text-[#9b9890]">{acc.city}</p>
                    <p className="text-[10.5px] text-emerald-300 capitalize mt-1">
                      {acc.diet.replace("_", " ")}
                      {acc.allergies.length ? ` · No ${acc.allergies[0]}` : ""}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* City */}
          <div className="space-y-2">
            <label className="text-[11px] uppercase tracking-wider font-semibold text-[#9b9890]">
              Delivery City
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CITIES.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCity(c)}
                  className={`rounded-full px-3 py-1 text-[12px] border cursor-pointer ${
                    city === c
                      ? "bg-[#ff7a00] text-black font-semibold border-[#ff7a00]"
                      : "bg-[#181816] border-white/12 text-[#c8c5bd]"
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>

          {/* Diet */}
          <div className="space-y-2">
            <label className="text-[11px] uppercase tracking-wider font-semibold text-[#9b9890]">
              Hard Dietary Rule
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DIETS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDiet(d)}
                  className={`rounded-full px-3 py-1 text-[12px] border capitalize cursor-pointer ${
                    diet === d
                      ? "bg-emerald-500 text-black font-semibold border-emerald-500"
                      : "bg-[#181816] border-white/12 text-[#c8c5bd]"
                  }`}
                >
                  {d.replace("_", " ")}
                </button>
              ))}
            </div>
          </div>

          {/* Allergens */}
          <div className="space-y-2">
            <label className="text-[11px] uppercase tracking-wider font-semibold text-[#9b9890]">
              Blocked Allergens (Server-Side Hard Block)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ALLERGENS.map((a) => {
                const selected = allergies.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`rounded-full px-3 py-1 text-[12px] border capitalize cursor-pointer ${
                      selected
                        ? "bg-red-500/25 border-red-400 text-red-200 font-semibold"
                        : "bg-[#181816] border-white/12 text-[#c8c5bd]"
                    }`}
                  >
                    {a.replace("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-[13px] text-[#e6e4dd] cursor-pointer">
            <input
              type="checkbox"
              checked={avoidTraces}
              onChange={(e) => setAvoidTraces(e.target.checked)}
              className="accent-[#ff7a00] h-4 w-4"
            />
            Also block dishes with cross-contamination traces (<code className="font-mono text-[11px] text-[#ffb066]">mayContainTraces</code>)
          </label>
        </div>

        <div className="flex justify-end gap-2.5 px-6 py-4 border-t border-white/10 bg-[#1a1a18]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-white/15 px-5 py-2 text-[13px] text-[#c8c5bd] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="rounded-full bg-[#ff7a00] hover:bg-[#ff8d21] text-black font-bold text-[13px] px-6 py-2 cursor-pointer"
          >
            {saving ? "Saving..." : "Save Safety Rules"}
          </button>
        </div>
      </div>
    </div>
  );
}
