type VoiceSource = {
  aiExperienceGeneration?: boolean;
  groundedExperience?: boolean;
  personalExperience?: unknown;
  contentMode?: string;
  categoryHint?: unknown;
};

// Keep the user's preference distinct from the shopping prompt's older switch
// that attributes other people's reviews to the author.
export function prepareExperienceVoice<T extends VoiceSource>(source:T): T & VoiceSource {
  if (source.aiExperienceGeneration !== true) return source;
  if (typeof source.personalExperience==='string' && source.personalExperience.trim()) {
    return {...source,aiExperienceGeneration:false,groundedExperience:false};
  }
  if (source.contentMode!=='affiliate') return source;
  return {...source,aiExperienceGeneration:false,groundedExperience:true};
}

function topicAdvice(topic:string,mode:string):string {
  if (mode==='affiliate' || mode==='mate') return '구매 전에 갈리는 조건 하나를 집는다. 제품의 확인된 특징이 어떤 환경에서는 편하고 다른 환경에서는 왜 걸리는지 구체적으로 설명한다.';
  if (/패션|코디|착장|fashion/i.test(topic)) return '한 착장에서 시선이 머무는 작은 디테일을 짚는다. 색이 다시 나타나는 위치나 옷의 길이가 만나는 지점을 보고, 그게 전체 인상을 어떻게 바꾸는지 붙인다. 착용감은 추측하지 않는다.';
  if (/스포츠|sports?/i.test(topic)) return '기록의 범위와 경기 전후 차이를 짚는다. 인터뷰라면 발언자의 말 두 대목을 나란히 놓고 결론이 갈리는 지점을 한 문장으로 해석한다. 다음 소집이나 경기를 기다리는 독자가 무엇을 보면 되는지 구체적으로 짚는다.';
  if (mode==='homefeed' || mode==='issue') return '인물의 발언이나 행동 하나에 초점을 맞춰 앞뒤 장면을 연결한다. 표정만으로 속마음을 지어내지 않는다.';
  return '독자가 실제로 망설일 만한 순간을 한 가지 고른다. 어느 조건에서 판단이 달라지는지 자료에 있는 차이로 설명한다.';
}

export function buildExperienceVoice(
  input:unknown, mode:string, register?:'plain'|'polite', topic?:string,
):string {
  if (!input || typeof input!=='object' || !['homefeed','issue','seo','affiliate','custom','mate'].includes(mode)) return '';
  const source=input as VoiceSource;
  const memo=typeof source.personalExperience==='string' && !!source.personalExperience.trim();
  if (!memo && source.aiExperienceGeneration!==true && source.groundedExperience!==true) return '';
  const voice = register==='plain' ? '인용문 밖의 서술은 평서체로 쓴다. 해요체나 독자에게 묻는 존댓말을 섞지 않는다.'
    : register==='polite' ? '인용문 밖에서는 선택한 존댓말을 유지한다. 친구에게 설명하듯 쓰되 억지 맞장구나 반말을 섞지 않는다.'
    : '첫 문장부터 끝까지 사용자가 선택한 말투와 높임을 유지한다.';
  return [
    '[관찰과 말투]',
    memo ? '작성자 메모에서 구체적인 순간 하나를 골라 그때의 조건과 판단을 본문과 연결한다. 실제로 겪은 일은 메모의 범위에서만 쓴다.'
      : '글에서 가장 설득력 있는 대목 한두 곳에만, 자료에 보이는 세부 사실 바로 뒤에 그 사실이 판단을 어떻게 바꾸는지 짧게 쓴다. 1인칭은 관찰·선택이나 가정형에만 쓴다. 구매·사용·시청·현장 방문과 타인의 후기를 내 체험으로 꾸미지 않는다.',
    topicAdvice(topic || (typeof source.categoryHint==='string'? source.categoryHint:''),mode),
    voice,
    '첫 문단은 독자가 궁금해하는 차이부터 보여준다. 소제목의 말을 바로 아래에서 되풀이하지 않는다. 연속한 두 문단이 같은 결론이라면 하나만 남긴다. “~한 셈이죠”, “~하는 대목입니다”, “~겠답니다” 같은 해설 대신 실제 장면을 쓴다.',
    '앞 문장을 다른 말로 되풀이하지 않는다. “저도 처음엔” 같은 상투적인 고백, 문단마다 던지는 질문, 습관적인 “~했죠”를 뺀다. 같은 어미를 세 번 잇지 말고 짧은 문장 뒤에는 이유를 자연스럽게 잇는다. 인용문은 원문 그대로 둔다.',
  ].join('\n');
}