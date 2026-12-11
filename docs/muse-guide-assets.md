# Muse 초대코드 안내 이미지

사용자가 제공한 Muse 화면을 바탕으로 built-in `image_gen`으로 편집한 안내 이미지입니다. 최종 파일은 `spa/public/images/muse-guide/`에 저장했습니다.

- `settings-menu.png`: 왼쪽 아래 메뉴와 설정 항목을 빨간 동그라미/화살표로 표시. 관련 없는 대화 영역은 제외.
- `settings-general.png`: 설정의 일반 메뉴를 표시. 제공된 화면은 이미 초대코드를 사용한 계정이므로 입력칸을 새로 만들어 넣지 않음.
- 우측 초대하기 버튼은 `MuseGuide.tsx`의 별도 위치 안내도이며 실제 캡처로 제시하지 않음.

## 초대 횟수 확인 (2026-12-11)

- [2026-12-10 이용자가 공개한 초대 화면과 설명](https://ai-muninn.com/en/blog/meta-muse-taiwan-invite-code-guide): 30 uses left 표시 사례 확인.
- [별도 이용자의 초기 이용 기록](https://note.com/hachi_ainote/n/n52dc8669ecf6): 30회 잔여 표시와 코드 입력 후 입력 항목이 사라지는 동작을 설명.
- 초기 공식 발표는 20명을 안내했으며, 현재 모든 계정에 동일하게 30회를 보장한다는 공식 문서는 확인하지 못함. 사이트에는 30회 표시 **사례**와 계정 화면 우선 확인을 함께 표기.
- 복사나 개인 사용 표시를 Muse의 실제 초대 잔여 횟수로 간주하거나 자동 차감하지 않음.

## Final prompts

### settings-menu.png

Edit the provided Korean Muse settings-menu screenshot for a public website help guide. Keep the native UI text and menu geometry exactly accurate. Crop the composition to the lower-left app corner and the open floating menu, omitting the unrelated Gmail / Google Calendar conversation visible in the upper-right background. Use a white background outside this crop. Add a bold red ellipse around the two-horizontal-lines menu icon at the lower left, another bold red rounded ellipse around the menu row labeled '설정' with the gear icon, and a short clear red arrow from the menu icon to the '설정' row. Keep the icons and Korean words unobscured and legible, no extra text, no new controls, no watermarks, no chat conversation text. Output a clean rectangular instructional screenshot crop at about 2x source resolution, landscape, opaque.

### settings-general.png

Edit the provided Korean Muse Settings > General screenshot for a public website tutorial. Preserve the screenshot content, layout and every Korean label exactly. Add only a bold red oval around the '일반' item selected in the left sidebar, and a clear red arrow that points from the circled left General item toward the '일반' heading at the top of the right pane. Do NOT add an invitation code field or button: this screenshot is already redeemed and intentionally shows none. Do NOT circle the 추가 토큰 balance, since that is not a field to click. Keep all labels unobscured and legible, no extra text or callouts, no cropping of the settings sidebar, no watermark. Opaque background, preserve wide aspect ratio; render sharply at about 2x source resolution.
