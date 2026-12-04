# Jeon-SeungHo.github.io

Seungho Jeon의 기술 블로그입니다. 주소: https://jeon-seungho.github.io

## 새 글 쓰는 법

1. `_templates/new-post.md`를 복사해서 `_posts` 폴더에 넣습니다.
2. 파일 이름을 `날짜-영어-제목.md` 형식으로 바꿉니다. 예: `2026-12-10-one-detector-three-datasets.md`
3. 맨 위 `---` 사이의 title, date, description을 고칩니다.
   - date가 지금 시각보다 미래면 글이 사이트에 안 보입니다.
4. 영어 문단을 쓰고, 바로 아래에 `> `로 시작하는 한국어 번역을 씁니다.
   - `> ` 안에 한글이 있으면 자동으로 번역 상자로 바뀌고, 독자가 숨기기/보기를 할 수 있습니다.
5. 저장한 다음 PowerShell에서:

```powershell
cd $HOME\dev\Jeon-SeungHo.github.io
git pull
git add --all
git commit -m "Add post: 제목"
git push
```

1~2분 뒤 사이트에 반영됩니다 (최대 10분).

## 사이트 이름·소개 바꾸기

- 사이트 제목, 설명: `_config.yml`
- 첫 화면 인사말: `index.html`
- 소개 페이지: `about.md`
