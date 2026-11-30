# QA checklist (run before delivering)

Every issue below shipped in at least one of V1–V3. The build's `WARN` lines catch some of them; the rest need you to proofread `out/_text.txt` against the script.

**Structure**
- [ ] SOP lists exactly the chapters that follow, same order, same count (V2 showed 4 with a garbled 4th while the VO says 3). *Build warns.*
- [ ] Every chapter has a connector line + chapter reveal (V3 had none for Ch-2/3). *Build warns per section.*
- [ ] Paired frames are structurally identical (5-years vs 10-years versions carry the same lines).
- [ ] Callbacks reuse the earlier frame's composition.

**Text**
- [ ] Spelling: correct script typos (HELO, SGHs, Sikkam, Matrilinieal, Alloted, Wasteage, REality). *Build flags known typos + unknown words if `pyspellchecker` is installed.*
- [ ] No Devanagari. *Build warns.*
- [ ] Every number matches the VO; Indian grouping (₹3,79,11,842), never ₹1,180,000,0. *Build warns on western grouping.*
- [ ] Data fields aren't copy-pasted (V1 ID tag had INFO = ₹50 Lakh, a copy of salary).
- [ ] No placeholder / lorem ipsum. *Build warns.*
- [ ] Sources: publication + date on SRC frames; highlight matches the exact sentence the VO reads. *Build warns if the highlight isn't in the body.*
- [ ] Real names researched where the doc asks (V1 left "Bank-1…Bank-4" for 1990s banks).

**Look**
- [ ] Only Impact + Bricolage; only BLUE #447599, RED #A4403B, YELLOW #D7A742 (+ ink/white). *Build warns on off-palette colours.*
- [ ] No text off-frame or overflowing. *Build warns.*
- [ ] All people are wooden-block figures with oval eyes, costume consistent per episode, and **head + neck + torso one block** (no visible neck or separate head piece).
- [ ] Plates read as matte paper craft like `assets/theme/`: no glossy/plastic/photoreal surfaces, no corrugated-cardboard look on things that aren't boxes, no saturated colours outside the three.
- [ ] Generated plates contain no stray text/logos; before/after plates share the camera angle.
- [ ] **Arjun matches the canonical sheet in every frame**: same face and hair, C-shaped toy hands (also in hand close-ups), thick block legs, same proportions. Regenerate any that drift.
- [ ] Props are paper craft (no glossy/plastic clipboards, boards or devices); lists use the kit `checklist`.
- [ ] Every India map has the correct outline and all state borders.
- [ ] SOP / QMARK "?" is the flat shard "?" made from the previous frame (`sop.qmark`), never a 3D or sculpted one.
- [ ] Data frames keep the backdrop and carry only what the VO says in that beat (no invented side panels).
- [ ] Pending `gen:` placeholders are listed in the final message (they are expected until images come back).

**Finish rules** (`finish_rules.md`: the hand fixes on the team's final PSDs)
- [ ] Headings and labels near-black Impact; red only on the number that hurts; green only for money left (and said in the report).
- [ ] No red box with white Impact used as a label (cream strip + small arrow, or a blue box).
- [ ] Receipt rows all one size (`"style":"receipt"`), never shrunk to fit; subtotal amount red.
- [ ] Sky backdrop on every paper frame unless the user asked for plain paper.
- [ ] Grid / meter / receipt shows the story state of this beat (carried over from the previous frame; rent matches where Arjun lives now).
- [ ] Arjun does not block the main object; a no-Arjun version offered where he stands at the centre of a scale.
- [ ] "Zoom in" delivered uncropped (the zoom is animation); checklists show every item, only the ticks change.
- [ ] More than one object of a kind = separate layers (heap items, scales and cash, bulbs, gauge needle, pie numbers).
- [ ] States of one graphic are `_b`/`_c` frames named by their state; listed in the report as one graphic.

**Image QC before showing** (`finish_rules.md` §5): one-block bodies for everyone; Arjun matches the episode's approved Arjun; normal proportions on props; stick-line smile, dot eyes; small C-hands; faces to camera in crowds, small Arjun in rooms with natural windows, buildings front-on and whole; skyline landmarks front-on; paper-craft objects; objects sit on a base or hang from a nail; open office with colleagues; screens empty.
