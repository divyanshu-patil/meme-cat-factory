# Cat Meme Editor — focused product specification

## Product goal

A lightweight visual editor for creating original, funny photoreal chibi-cat reaction images, GIFs and short videos in under five minutes. Designed specifically for one creator who does not know Photoshop and wants to avoid editing every cat meme from scratch.

Reference for the aesthetic: https://x.com/fatbellybob — oversized cat heads, round bodies, tiny paws, costumes, props, white backgrounds and silly expressions. Build an original character library; do not copy the reference character or scrape/reupload other creators' clips.

## The daily workflow

1. Pick one of five original cats.
2. Pick a pose or reaction (sad, staring, dancing, eating, confused, etc.).
3. Adjust the pose, choose an accessory or a prop, and optionally add a caption.
4. Preview as a still or a short looping animation.
5. Export the media, then manually publish it.

The user should be able to make a good-looking meme without learning layers, masks, keyframes or video editing terminology.

## P0 — Must-have features

### 1. Character & body-part library

- Ship five distinguishable cat character packs. Each pack has an oversized head, round torso, front paws/arms, hind paws/feet and tail.
- Import transparent PNG sprite sheets or individual PNG parts. Offer automatic splitting by transparent gaps, with a simple manual crop/bounding-box editor when detection is wrong.
- Tag every part with character, body part and view (front, front-left/right three-quarter, left/right side, rear). Allow a missing angle to remain unavailable; never stretch a front view into a profile.
- Once imported, remember part assignments, pivots and default positions. The creator should not have to separate the same sprite sheet again.
- Allow duplicate/edit of a character pack and saving newly imported parts. Preserve the original PNGs.
- Preview an assembled character from each available angle. Changing angle automatically swaps to matching assets and pose anchors.

### 2. One-click cat assembly and posing

- One-click insert a complete default cat.
- Drag heads, hands, feet and tails around directly on the canvas. Use obvious handles for rotate, scale, flip and move.
- Built-in joint/pivot anchors: neck, shoulders, hips and tail base. Parts snap to anchors but can be freely adjusted.
- Body controls: head size, eye/head variants where available, belly width/height, paw size, tail curve/rotation, whole-cat scale. Use easy sliders and sensible limits rather than Photoshop filters.
- Allow selecting an individual paw or body part; lock/hide/delete parts, bring forward/send backward, duplicate, reset pose and undo/redo.
- A secondary part/stack list is available but not required for basic editing.
- Save an assembled, customized cat as a reusable character preset.

### 3. Expressions & reaction presets

- Swap compatible head sprites to represent happy, sad, embarrassed, angry, confused, sleepy, shocked, bored and blank expressions where assets exist.
- Include hand-posed reaction presets: staring, covering face, pointing, waving, shrugging, sitting, lying down, sleeping, hugging, eating and holding something.
- Apply preset pose non-destructively. Retain your chosen character, accessories and background where compatible.
- Allow saving any custom pose as a preset with a thumbnail.
- No fake expression control if matching art is missing; make importing an alternate head straightforward.

### 4. Props, clothes and accessories

- Drag and drop transparent PNG props: glasses, hats, headphones, laptops, phones, food, blankets, mugs, hearts, little signs and flowers.
- Props attach to a selected anchor, e.g. glasses to head or mug to paw. Anchored props follow position, scale and rotation when the cat animates.
- Easy recoloring where practical, duplicate/mirror and rotate. Let user import their own PNG accessories.
- Outfit overlays sit on the appropriate body part and follow its animation. Begin with a small library of generic original outfits, not licensed character costumes.
- Allow at least two cats in one scene for interaction memes.

### 5. Meme canvas

- Default 1080 × 1080 square with white background.
- Presets: square, portrait 4:5, 9:16 and landscape 16:9; custom size.
- Background options: transparent, solid color, simple gradient or uploaded image.
- Optional soft oval floor shadow, with toggle and sliders for opacity, size and blur.
- Optional simple text/caption: font, size, alignment, color, outline. No text is the default.
- Canvas zoom, pan, alignment guides, center, safe margins and fit-to-canvas.
- Export exactly the composition visible in the preview, with no editor chrome.

### 6. Simple animation (no professional timeline required)

- A single switch changes between still and animated mode.
- Animation presets: blink, idle breathing, tiny bounce, head tilt, nod/shake, belly jiggle, paw wave, tail wag, crying reaction, excited jump and dance. Each has speed and intensity controls.
- Presets operate on the cat's named body-part anchors so they work across character packs.
- Combine compatible motions (e.g. blink + idle breathing + tail wag). Preview continuously.
- Basic manual timeline for 1–10 second scenes: set duration; play/pause/seek; click an object and add position/rotation/scale keyframes. Default easing and an obvious loop toggle. Advanced curve editor is out of scope.
- Animation should loop cleanly, with ending pose matching starting pose for loops.
- Optional replacement frames/head swaps for eyes or mouths if artwork exists.
- Keep each character separate so two cats can perform different motions simultaneously.

### 7. Templates and variations

- Starter templates: cat staring at camera, cat with comically large belly, cat holding food, cat with glasses and laptop, two cats hugging, shocked cat, sleepy cat, cat waving, cat running, and cat behind a desk.
- One click duplicates a meme as a new variant with a different cat, expression, prop or background.
- Favorite templates and recently used assets appear first.
- Save your own complete scene as a template and reopen it later.
- All assets, poses, animations and templates are locally reusable.

### 8. Export and save

- Still image: PNG with genuine alpha transparency when transparent background is selected; JPG for opaque scenes if desired.
- Animation: GIF (transparent when feasible and clearly previewed), MP4 H.264 for social posting (with a chosen opaque background), optional WebM with alpha if supported.
- Quality presets: 1080px stills, 720p or 1080p videos, 12/24/30 fps; estimate file size where possible. GIF can use a smaller width and lower fps to reduce file size.
- Name outputs descriptively and provide a downloadable file.
- Autosave editable projects locally; reopen with all layers, poses, custom assets and keyframes intact. Manual save/export of a portable project bundle, including assets, for backups.
- Never post to X automatically. Export a draft asset and let the human choose whether to publish. Do not claim AI-generated or automated content is guaranteed to qualify for payouts.

## UI layout

- **Left panel:** five cat cards, poses, expressions, accessories and templates, with search and thumbnails.
- **Center:** large live canvas and drag handles.
- **Right panel:** only relevant controls for the selected cat/part/prop; easy sliders, not a dense professional inspector.
- **Bottom:** animation presets and optional compact timeline, only shown in animated mode.
- **Top:** new project, undo/redo, canvas size, preview, save and export.

First-run experience: open with a cat already assembled on a white canvas, several ready-to-use reaction presets, and an obvious Export button. No tutorial is required to produce a first meme.

## P1 — Only after P0 works well

- Custom outline/blur/distortion presets; soft vintage photo-meme effect.
- Optional manual mesh warping for belly and face, with a small control-point grid. Do not build a full Photoshop Liquify clone.
- Create reusable prop attach points visually.
- A small expression editor for switching and blending alternate head sprites.
- Batch-render several manually selected scene variants for review; no automatic posting or automatic engagement.
- Import/export curated user-owned asset packs.

## Out of scope

- Full image editor, vector drawing suite, 3D modeling or game engine.
- Generating cats with AI as a required workflow, face-swapping other creators' assets, or sourcing media by scraping social platforms.
- Complex bone rigging, compositing nodes, music libraries, cloud accounts, subscriptions, team collaboration, social feed, auto-upload or engagement bots.
- Crypto, tokens, analytics dashboard and monetization management.
- AI-generated content eligibility guarantees. Originality, licensing, and platform rules remain the creator's responsibility.

## Acceptance criteria for the first working release

- Import one transparent sprite sheet, split and assign its parts, assemble a cat, save the pack, and reopen it with all assignments intact.
- Load five original character packs with separate parts and multiple available views.
- Make a new meme using one click for pose, one prop, and one click to export in under five minutes, with no external image editor.
- Change a character's proportions and rotate each part independently without breaking a saved pose or altering the underlying asset.
- Swap available angles and expressions correctly; anchored accessories stay attached during animation.
- Add a second cat, apply different reaction animations, preview a clean loop, and export a playable MP4/GIF.
- Export a true transparent PNG with no background matte, clipping errors or UI elements.
- Save and reopen the project, including all custom artwork and settings, without losing editability.

**Priority:** A fast, reliable daily meme workflow is more important than building a general-purpose design tool.
