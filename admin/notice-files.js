// Keep local File objects separate from public attachment metadata. No network requests here.
(function () {
    'use strict';
    const input = document.getElementById('notice-upload');
    const box = document.getElementById('notice-files');
    const info = document.getElementById('notice-file-info');
    const max = 10 * 1024 * 1024;
    let items = [], original = [], pending;
    const size = n => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.ceil(n / 1024)) + ' KB';
    function draw(error) {
        box.replaceChildren();
        items.forEach(item => {
            const row = document.createElement('div');
            const label = document.createElement('span');
            const action = document.createElement('button');
            label.textContent = item.name + ' · ' + size(item.size) + (item.id ? ' · 등록됨' : ' · 새 파일');
            action.type = 'button';
            action.textContent = '빼기';
            action.setAttribute('aria-label', item.name + ' 첨부에서 빼기');
            action.addEventListener('click', () => {
                items = items.filter(value => value !== item);
                draw();
                input.focus();
            });
            row.append(label, action);
            box.append(row);
        });
        info.textContent = error || (items.length ? items.length + '개 · 합계 ' + size(items.reduce((n,item) => n + item.size, 0)) : '');
        info.style.color = error ? '#ff8090' : '';
    }
    input.addEventListener('change', () => {
        const files = Array.from(input.files || []);
        input.value = '';
        if (!files.length) return;
        if (items.length + files.length > 5) return draw('한 번에 5개까지 첨부할 수 있습니다.');
        const next = items.slice();
        for (const file of files) {
            const name = file.name.trim();
            if (!file.size || name.length > 120 || /^\./.test(name) || /[\\/:*?"<>|\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(name) ||
                !/\.(pdf|txt|csv|zip|hwpx?|docx|xlsx|pptx|jpe?g|png|webp)$/i.test(name)) {
                return draw('추가하지 못했습니다. 파일 형식과 이름, 빈 파일 여부를 확인하세요.');
            }
            if (next.some(item => item.name === name)) return draw('같은 이름의 파일이 있습니다. 교체하려면 기존 파일을 먼저 빼세요.');
            next.push({name, size:file.size, file});
        }
        if (next.reduce((n,item) => n + item.size, 0) > max) return draw('추가하면 합계 10 MB가 넘습니다. 더 작은 파일을 선택하세요.');
        items = next;
        draw();
    });
    function serialize(item) {
        if (item.id) return Promise.resolve({id:item.id});
        return new Promise((resolve,reject) => {
            const reader = new FileReader();
            reader.onerror = reader.onabort = () => reject(new Error('파일을 읽지 못했습니다. 다시 선택해 주세요.'));
            reader.onload = () => resolve({name:item.name, size:item.size, data:String(reader.result).split(',')[1]});
            reader.readAsDataURL(item.file);
        });
    }
    function verify(saved, returned) {
        const actual = saved || [];
        if (actual.length !== items.length || actual.some((f,i) =>
            !/^nf_[0-9a-f]{32}$/.test(f.id) || f.name !== items[i].name || f.size !== items[i].size ||
            (items[i].id && f.id !== items[i].id) || (returned && f.id !== returned[i]?.id))) {
            throw new Error('서버에 저장된 첨부가 다릅니다. 목록을 새로고침해 확인하세요.');
        }
    }
    window.noticeFiles = {
        reset(files) {
            pending = undefined;
            items = (files || []).map(({id,name,size}) => ({id,name,size}));
            original = items.map(item => item.id);
            input.value = '';
            draw();
        },
        original: () => original.slice(),
        requestId(fields) {
            const key = JSON.stringify(fields);
            if (!pending || pending.key !== key || pending.items !== items) {
                pending = { key, items, id:crypto.randomUUID() };
            }
            return pending.id;
        },
        list: () => items.slice(),
        payload: () => Promise.all(items.map(serialize)),
        verify,
    };
}());
