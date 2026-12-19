# Start here: Cyber-splainer Ep 4 pro, next session

How to use this: open Claude Code **on the Mac** in `~/code/video/cyber-splainer-ep4-pro/` (Claude desktop app, or `claude` in Terminal from that folder) and paste everything below the line as the first message.

---

Continue the Cyber-splainer Ep 4 pro explainer build ("Nobody clicked anything", Digital Shield, about 60 s, 16:9 then 9:16). The project folder is `~/code/video/cyber-splainer-ep4-pro/`.

## Start
1. Load the `tcc-video-playbook` skill.
2. Read the OneDrive handover, which is the current version (updated 19 Dec from a cloud session): https://liquidcloud-my.sharepoint.com/personal/brian_tccrew_co_za/Documents/08.%20Explainer%20videos/Cyber-splainer%20Ep%204%20AI%20assistant%20leak/HANDOVER.md
   (Microsoft 365 connector: `sharepoint_search` for "HANDOVER" in folder "Cyber-splainer Ep 4 AI assistant leak", then `read_resource`.)
3. Copy it over `~/code/video/cyber-splainer-ep4-pro/HANDOVER.md`, since the Mac copy is out of date.

## What changed on 18 and 19 Dec
- Animatic v06 (`tests/animatic-v06-Serena-Premium.mp4`) approved.
- Open questions answered:
  1. Bots use Meshy rigs, not hand posing in Blender.
  2. Beat 8 ("patch fast") uses the admin character.
  3. The end beat shows the CDM grid with the Data and Protect cell lit.
- All three characters are already rigged (Mixamo skeleton) and animated in Meshy. Download them with `download_model` on the animation task ids:

| Character | Model task id | Animation task ids |
|---|---|---|
| Admin (green top, lanyard) | 01a26dda-f589-716c-80d2-f0ade547bc73 | 01a26e5e-596a-77fe-bff0-83d761626df4, 01a26eb7-56b5-75da-b3b4-ecb4959231fe, 01a27603-5d36-7202-a21c-27297828ad99 (Jump Over Obstacle) |
| Good bot (sage and cream) | 01a26e55-a9a3-728e-8a18-9fd4c3aa8fb8 | 01a26e56-acbc-769b-b3a7-6d2a3cb42df8 (Wave One Hand), 01a26e56-ae7e-71ea-9ca3-e04582a7cd5f (Talk with Hands Open), 01a26e56-afe7-712e-8a42-0c061a5c7b1a |
| Bad bot (charcoal, red eyes) | 01a26e56-891e-7593-9537-b9911be5370b | 01a26e56-de37-73fa-b363-d5cc8363afa9 (Idle), 01a26e56-dfaf-70df-8be2-c3656e361902 (Sneaky Walk), 01a26e56-e12a-72df-bb9e-b7555d9b02ec |

Extra actions (for example the admin typing for beat 8) cost 3 credits each with `animate_model`. Balance was 1,001 on 18 Dec. Ask Brian before spending.

## Do now (no narration needed)
1. Read Cato's own ReLeak post, update `facts.md`, and flag anything that changes a line in `beats.md`.
2. Stage 5 storyboard with the `tcc-explainer-storyboard` skill, built from `storyboard/preview/p01.png` to `p11.png`. Fix these:
   - Beat 4: move the server right and down, out of the headline area.
   - Beat 5: move the phone right, off the source tag.
   - Beat 7: the house shell reads as a box from above; make the files bigger or lower the camera.
   - Use the rigged animations in place of the static bot poses, and the admin character in beat 8.
   - End beat: the CDM grid with the Data and Protect cell lit.

   Re-render stills with:
   `/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P blender/ep4_previews.py -- [p1 p2 ...]`
3. Make a five-second test of beat 7 (the riskiest shot).
4. Show Brian the storyboard sheet and the beat 7 test for approval.

## Waiting on Brian
He records the 10 lines in the Descript project "TCC - Cyber-splainer Ep 4 pro - narration" (still empty on 19 Dec). Once the take exists, clean it, export WAV plus SRT to `audio/`, and re-time `beats.md` to it. Don't start stage 6 until every box under "Ready for Code" in the handover is ticked.

## Done looks like
The storyboard and beat 7 test are approved, `facts.md` is final, and the handover is updated on both the Mac and OneDrive (log line, ticked boxes, next steps).
