/**
 * 네이버 스마트에디터 ONE 관련 셀렉터
 */
import type { SelectorEntry, SelectorMap } from './types';

export type EditorSelectorKey =
  | 'documentTitle'
  | 'titleText'
  | 'bodyText'
  | 'bodyFocusable'
  | 'contentEditable'
  | 'mainContainer'
  | 'editingArea'
  | 'textParagraph'
  | 'allTextElements'
  | 'editorContainer'
  | 'writeArea'
  | 'mainFrame'
  | 'mainFrameByName'
  | 'mainFrameByClass'
  | 'boldButton'
  | 'underlineButton'
  | 'fontSizeButton'
  | 'quotationButton'
  | 'quotationPopup'
  | 'viewModeTablet'
  | 'alignDropdownButton'
  | 'alignCenterButton'
  | 'alignLeftButton'
  | 'popupLayer'
  | 'autocompleteLayer'
  | 'stickerLayer'
  | 'allPopups';

const entry = (primary: string, fallbacks: readonly string[], description: string): SelectorEntry => ({
  primary, fallbacks, description,
});

export const EDITOR_SELECTORS: SelectorMap<EditorSelectorKey> = {
  // --- 제목 ---
  documentTitle: entry(
    '.se-section-documentTitle',
    [
      '.se-documentTitle',
      '[data-name="documentTitle"]',
      '[class*="documentTitle"]',
      '[class*="DocumentTitle"]',
      '[class*="title"][contenteditable="true"]',
      '[contenteditable="true"][aria-label*="제목"]',
      '[contenteditable="true"][data-placeholder*="제목"]',
      '[placeholder*="제목"]',
    ],
    '제목 입력 영역 (섹션)',
  ),
  titleText: entry(
    '.se-section-documentTitle .se-title-text',
    [
      '.se-title-text',
      '.se-documentTitle-text',
      '.se-section-documentTitle [contenteditable="true"]',
      '.se-documentTitle [contenteditable="true"]',
      '[data-name="documentTitle"] [contenteditable="true"]',
      '[class*="documentTitle"] [contenteditable="true"]',
      '[contenteditable="true"][aria-label*="제목"]',
      '[contenteditable="true"][data-placeholder*="제목"]',
      '[placeholder*="제목"]',
    ],
    '제목 텍스트 요소',
  ),

  // --- 본문 ---
  bodyText: entry(
    '.se-section-text',
    ['.se-main-container', '.se-editing-area', '.se-component-content'],
    '본문 편집 영역',
  ),
  bodyFocusable: entry(
    '.se-section-text',
    [
      '.se-main-container .se-editing-area',
      '.se-editing-area',
      '.se-component-content',
      '[contenteditable="true"]',
    ],
    '본문 포커스 대상 (setBold 등에서 사용)',
  ),
  contentEditable: entry(
    '[contenteditable="true"]',
    ['.se-text-paragraph[contenteditable]', '.se-component-content[contenteditable]'],
    '편집 가능한 요소 (범용 폴백)',
  ),
  mainContainer: entry(
    '.se-main-container',
    ['.se-editor-container', '#se-editor'],
    '에디터 메인 컨테이너',
  ),
  editingArea: entry(
    '.se-editing-area',
    ['.se-content', '.se-main-container .se-editing-area'],
    '에디터 편집 영역',
  ),
  textParagraph: entry(
    '.se-text-paragraph',
    ['.se-section-text p', '.se-module-text p'],
    '텍스트 문단 요소',
  ),
  allTextElements: entry(
    '.se-section-text',
    ['.se-module-text', '.se-text-paragraph', '.se-component'],
    '모든 텍스트 요소 (querySelectorAll용)',
  ),

  // --- 컨테이너 / 프레임 ---
  editorContainer: entry(
    '.se-container',
    ['#write_area', '.se-editor-wrap'],
    '편집기 최외곽 컨테이너',
  ),
  writeArea: entry(
    '#write_area',
    ['.se-container', '.editor_area'],
    '작성 영역',
  ),
  mainFrame: entry(
    '#mainFrame',
    ['iframe[name="mainFrame"]', 'iframe.se-main-frame', 'iframe#mainFrame'],
    '에디터 메인 iframe',
  ),
  mainFrameByName: entry(
    'iframe[name="mainFrame"]',
    ['#mainFrame', 'iframe.se-main-frame'],
    '에디터 iframe (name 속성)',
  ),
  mainFrameByClass: entry(
    'iframe.se-main-frame',
    ['iframe[name="mainFrame"]', '#mainFrame'],
    '에디터 iframe (class)',
  ),

  // --- 도구모음 ---
  boldButton: entry(
    'button[data-name="bold"]',
    [
      'button.se-toolbar-button[data-command="bold"]',
      'button[aria-label*="굵게"]',
      'button[title*="굵게"]',
    ],
    '굵게 버튼',
  ),
  underlineButton: entry(
    'button[data-name="underline"]',
    [
      'button.se-toolbar-button[data-command="underline"]',
      'button[aria-label*="밑줄"]',
      'button[title*="밑줄"]',
    ],
    '밑줄 버튼',
  ),
  fontSizeButton: entry(
    'button.se-font-size-code-toolbar-button[data-name="font-size"]',
    [
      'button[data-name="font-size"]',
      '.se-toolbar-button[aria-label*="크기"]',
      'button.se-toolbar-button-fontSize',
    ],
    '폰트 크기 버튼',
  ),
  quotationButton: entry(
    'button[data-name="quotation"]',
    ['button.se-toolbar-button-quotation', 'button[aria-label*="인용"]'],
    '인용구 버튼',
  ),
  quotationPopup: entry(
    '.se-popup-quotation',
    ['.se-toolbar-layer-quotation', '.se-popup-layer'],
    '인용구 스타일 팝업',
  ),

  // --- 뷰 모드 / 정렬 (v2.10.x 모바일 친화 자동화) ---
  // [2026-07-25 Playwright 실측] 단일 사이클 토글: PC→모바일→태블릿→PC.
  // class/텍스트 = "현재 상태", data-log = "클릭 시 목적지".
  //   PC 상태:     class device-desktop, data-log flbbtn.vmobile,  라벨 "PC 화면"
  //   모바일 상태: class device-mobile,  data-log flbbtn.vtablet,  라벨 "모바일 화면"
  //   태블릿 상태: class device-tablet,  data-log flbbtn.vdesktop, 라벨 "테블릿 화면"
  // 따라서 클릭 대상은 "PC 상태 버튼"만 등록한다 — 이미 모바일이면 매칭 자체가 안 돼
  // 클릭이 스킵되고(멱등), 모바일 상태 버튼을 클릭 대상으로 넣으면 태블릿으로 이탈한다.
  // 태블릿 상태(2클릭 필요)와 미지의 UI는 editorHelpers의 스캔 폴백이 처리.
  viewModeTablet: entry(
    'button[data-log="flbbtn.vmobile"]',
    [
      'button.__mode-button.se-util-button-device-desktop',
      'button.se-util-button-device-desktop',
    ],
    '기기 화면 토글 (PC 상태에서만 매칭 — 클릭 시 모바일 화면)',
  ),
  alignDropdownButton: entry(
    'button[data-name="align-drop-down-with-justify"]',
    [
      'button.se-align-center-toolbar-button',
      'button[data-log="prt.align"]',
      'button.se-property-toolbar-drop-down-button[data-name*="align"]',
    ],
    '정렬 드롭다운 버튼',
  ),
  alignCenterButton: entry(
    'button.se-toolbar-option-align-center-button',
    [
      'button[data-value="center"][data-name="align-drop-down-with-justify"]',
      'button[data-log="prt.center"]',
      'button.se-toolbar-option-icon-button[data-value="center"]',
    ],
    '가운데 정렬 옵션 (드롭다운 펼친 후)',
  ),
  // 문단 정렬의 기본은 automation/paragraphAlign.ts 가 정한다 (2026-12-30 부터 가운데)
  alignLeftButton: entry(
    'button.se-toolbar-option-align-left-button',
    [
      'button[data-value="left"][data-name="align-drop-down-with-justify"]',
      'button[data-log="prt.left"]',
      'button.se-toolbar-option-icon-button[data-value="left"]',
    ],
    '왼쪽 정렬 옵션 (드롭다운 펼친 후)',
  ),

  // --- 팝업 / 레이어 ---
  popupLayer: entry(
    '.se-popup-layer',
    ['[class*="popup"]', '[class*="layer"]'],
    '범용 팝업 레이어',
  ),
  autocompleteLayer: entry(
    '.se-autocomplete-layer',
    ['.se-autocomplete-popup', '[class*="autocomplete"]'],
    '자동완성 레이어',
  ),
  stickerLayer: entry(
    '.se-sticker-layer',
    ['.se-sticker-popup', '[class*="sticker"]'],
    '스티커 레이어',
  ),
  allPopups: entry(
    '.se-popup',
    ['.se-panel', '.se-layer', '.se-modal'],
    '모든 팝업/모달/레이어 (querySelectorAll용)',
  ),
};
