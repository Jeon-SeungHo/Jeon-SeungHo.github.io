---
title: "KakaoTalk on Ubuntu 24.04 | 우분투 24.04 카카오톡 설치"
date: 2026-12-09 09:00:00 +0900
description: "There’s no KakaoTalk for Linux. This is the Wine 11 + DXVK setup that runs the Windows app on Ubuntu 24.04 with Korean input, a dock icon, autostart and a tray icon. Tested end to end."
tags: [dev-setup, ubuntu, wine, kakaotalk]
category: dev-setup
---

## Why this post

There’s no KakaoTalk for Linux. If you use Ubuntu in Korea, sooner or later you need it anyway. This is the setup that finally worked on my laptop: the Windows version of KakaoTalk, running through **WineHQ 11 stable + a KakaoTalk-only Wine environment + DXVK + a launcher script**.

> 리눅스용 카카오톡은 없다. 한국에서 우분투를 쓰면 언젠가는 그래도 필요해진다. 이건 내 노트북에서 마침내 통한 구성이다. 윈도우용 카카오톡을 WineHQ 11 stable + 카카오톡 전용 Wine 환경 + DXVK + 실행 스크립트로 돌린다.

I tested it end to end on December 9, 2026, on a Lenovo Legion Pro 5 (16IAX10) with Ubuntu 24.04: install, login, and chatting.

> 2026년 12월 9일, Ubuntu 24.04가 깔린 Lenovo Legion Pro 5(16IAX10)에서 설치, 로그인, 채팅까지 처음부터 끝까지 확인했다.

When it’s done, it works almost like on Windows:

- Launch from the app menu or dock. Click again and the existing window comes up.
- Type Korean with the Han/Eng key, with Korean fonts showing correctly.
- Autostart on login, a tray icon in the top bar, and new-message popups.
- Received files land in your Ubuntu Downloads folder.

> 완성되면 윈도우와 거의 같게 동작한다.
>
> - 앱 메뉴나 독에서 아이콘으로 실행, 다시 누르면 기존 창이 올라온다.
> - 한/영 키로 한글 입력, 한글 폰트도 정상 표시.
> - 로그인 시 자동 시작, 상단바 트레이 아이콘, 새 메시지 팝업.
> - 받은 파일은 우분투 다운로드 폴더에 저장.

<figure class="diagram">
<img src="/assets/img/posts/kakaotalk-ubuntu-2404/how-it-fits.svg" alt="Dock icon runs the launcher script, which starts KakaoTalk inside its own Wine prefix">
<figcaption><strong>How the pieces fit.</strong> You always start KakaoTalk through the launcher script, never directly.</figcaption>
</figure>

<details class="note">
<summary>In plain words: Wine, prefix, DXVK</summary>
<p><strong>Wine</strong> lets Linux run Windows programs. It isn’t an emulator. It translates Windows system calls into Linux ones on the fly.</p>
<p>A <strong>prefix</strong> is a folder that acts like a fake Windows C: drive. We make one just for KakaoTalk (<code>~/.wine-kakao</code>), so it never mixes with other Windows apps, and backing up or deleting it is one folder.</p>
<p><strong>DXVK</strong> translates Windows graphics calls (DirectX) into Vulkan, which Linux GPUs speak well. Without it, the current KakaoTalk doesn’t redraw its window properly.</p>
<p class="note-ko">Wine은 리눅스에서 윈도우 프로그램을 돌리게 해 준다. 에뮬레이터가 아니라, 윈도우의 시스템 호출을 그 자리에서 리눅스 호출로 바꿔 준다.</p>
<p class="note-ko">prefix는 가짜 윈도우 C 드라이브 역할을 하는 폴더다. 카카오톡 전용으로 하나(<code>~/.wine-kakao</code>) 만들면 다른 윈도우 프로그램과 섞이지 않고, 백업이나 삭제도 폴더 하나로 끝난다.</p>
<p class="note-ko">DXVK는 윈도우의 그래픽 호출(DirectX)을 리눅스 GPU가 잘 아는 Vulkan으로 바꿔 준다. 이게 없으면 최신 카카오톡은 창을 제대로 다시 그리지 못한다.</p>
</details>

### The files you end up with

| Location | What it does |
| --- | --- |
| `~/.wine-kakao/` | KakaoTalk’s own Wine environment. The app, settings and chat cache all live here |
| `~/.wine-kakao/drive_c/users/<username>/AppData/Local/Programs/Kakao/KakaoTalk/bin/KakaoTalkUI.exe` | The KakaoTalk program (2026 version) |
| `~/.local/bin/kakaotalk` | Launcher script. Sets up Korean input and locale, then starts KakaoTalk |
| `~/.local/share/applications/kakaotalk.desktop` | App menu and dock icon |
| `~/.config/autostart/kakaotalk.desktop` | Starts KakaoTalk on login |

> 표: 최종 구성 파일. `~/.wine-kakao/`는 카카오톡 전용 Wine 환경(본체·설정·대화 캐시가 전부 여기), `KakaoTalkUI.exe`는 카카오톡 실행 파일(2026년 버전 기준), `~/.local/bin/kakaotalk`은 한글 입력·로케일 설정 후 카카오톡을 켜는 실행 스크립트, 나머지 두 `.desktop` 파일은 앱 메뉴·독 아이콘과 로그인 시 자동 시작.

Paste each command block into the terminal (Ctrl+Alt+T) **as a whole block**. In the terminal, paste is Ctrl+Shift+V. Paste only part of a block, and a quote or a line goes missing (see Troubleshooting).

> 명령은 터미널(Ctrl+Alt+T)에 코드 블록 하나를 통째로 붙여 넣는다. 터미널 붙여넣기는 Ctrl+Shift+V다. 블록을 일부만 붙이면 따옴표나 줄이 빠져 오류가 난다(문제 해결 참고).

## The whole thing at a glance

First time, read each step as you go. Reinstalling later, this table is all you need.

| Step | What | Key command or place |
| --- | --- | --- |
| 0 | Pre-check | `lsb_release -cs` → noble, remove old wine, Korean locale |
| 1 | Install Wine 11 | Add the WineHQ repo → `winehq-stable`, `winetricks`, Nanum fonts, `ibus-hangul` |
| 2 | KakaoTalk prefix + DXVK | `WINEPREFIX=~/.wine-kakao wineboot -u` → `winetricks -q dxvk` |
| 3 | Install KakaoTalk, log in | `WINEPREFIX=~/.wine-kakao LANG=ko_KR.UTF-8 wine KakaoTalk_Setup.exe` |
| 4 | Launcher script | Write `~/.local/bin/kakaotalk` → run the checklist |
| 5 | Fonts and scaling | KakaoTalk font → Nanum Gothic, `winecfg` DPI |
| 6 | Icon, autostart, tray | Register `kakaotalk.desktop`, copy it to autostart |
| 7 | Files, updates, backup | Save to `Z:\home\<username>\Downloads`, back up `~/.wine-kakao` |

> 처음 설치할 때는 단계마다 읽으면서 진행하고, 다시 설치할 때는 이 순서표만 봐도 된다. (표: 0 사전 점검 → 1 Wine 11 설치 → 2 전용 환경 + DXVK → 3 카카오톡 설치·로그인 → 4 실행 스크립트 → 5 폰트·화면 배율 → 6 아이콘·자동 시작·트레이 → 7 파일·업데이트·백업)

## Step 0. Pre-check

Check these four first, and you won’t have to undo anything halfway.

> 아래 네 가지를 먼저 확인하면 중간에 되돌릴 일이 생기지 않는다.

**① Ubuntu version.** You should see `noble`. Then you can follow this post exactly.

```bash
lsb_release -cs
```

> ① 우분투 버전 확인. `noble`이 나와야 이 글을 그대로 따라 할 수 있다.

**② Any old Wine?** Nothing printed means you’re good. If Ubuntu’s own `wine` package shows up, it conflicts with WineHQ’s, so remove it first.

```bash
dpkg -l | grep -i wine
# Run only if something showed up
sudo apt remove --autoremove wine wine64 wine32
```

> ② 예전에 설치한 Wine이 있는지 확인. 아무것도 안 나오면 통과다. 우분투 기본 `wine` 패키지가 나오면 WineHQ판과 충돌하니 먼저 지운다.

**③ Korean locale.** If you see `ko_KR.utf8`, you’re good. If not, run the second line.

```bash
locale -a | grep -i ko_KR
sudo locale-gen ko_KR.UTF-8
```

> ③ 한국어 로케일 확인. `ko_KR.utf8`이 보이면 통과다. 안 보이면 두 번째 줄을 실행한다.

**④ Free disk space.** 3 GB free in your home folder is plenty (Wine environment + KakaoTalk + received files).

```bash
df -h ~
```

> ④ 디스크 여유 공간. 홈 폴더에 3GB 이상 비어 있으면 충분하다(Wine 환경 + 카카오톡 + 받은 파일).

Keep your phone’s KakaoTalk nearby. The first PC login asks you to verify the device on your phone.

> 휴대폰 카카오톡을 옆에 두자. PC 첫 로그인 때 휴대폰으로 기기 인증을 한다.

## Step 1. Install Wine 11

Ubuntu’s own Wine (9.0) is old and can still have Korean input composition problems. So install the latest stable (11.x) from the official WineHQ repository. Wine 11.0 is the stable release from January 2026.

> 우분투 기본 저장소의 Wine(9.0)은 오래돼서 한글 조합 문제가 남아 있을 수 있다. 그래서 WineHQ 공식 저장소에서 최신 stable(11.x)을 설치한다. Wine 11.0은 2026년 1월에 나온 안정판이다.

```bash
# 1) Turn on 32-bit support
sudo dpkg --add-architecture i386

# 2) Register the WineHQ signing key
sudo mkdir -pm755 /etc/apt/keyrings
sudo wget -O /etc/apt/keyrings/winehq-archive.key https://dl.winehq.org/wine-builds/winehq.key

# 3) Add the repository for Ubuntu 24.04 (noble)
sudo wget -NP /etc/apt/sources.list.d/ https://dl.winehq.org/wine-builds/ubuntu/dists/noble/winehq-noble.sources

# 4) Install (with helper tools)
sudo apt update
sudo apt install --install-recommends winehq-stable
sudo apt install winetricks fonts-nanum fonts-nanum-extra ibus-hangul
```

> 32비트 지원을 켜고, WineHQ 서명 키를 등록하고, Ubuntu 24.04(noble)용 저장소를 추가한 다음, Wine과 보조 도구(winetricks, 나눔 폰트, 한글 입력기)를 설치한다.

Check:

```bash
wine --version   # wine-11.x means success
```

> 확인: `wine-11.x`가 나오면 성공이다.

- If you get `winehq-stable : Depends: wine-stable (= ...)`, run `sudo apt install wine-stable` first, then run part 4) again.
- `winehq-stable` also creates the `/usr/bin/wine` command. If you install only `wine-stable`, the command lives only inside `/opt/wine-stable/bin/`. So install `winehq-stable`.

> - `winehq-stable : Depends: wine-stable (= ...)` 오류가 나면 `sudo apt install wine-stable`을 먼저 실행하고 4)를 다시 실행한다.
> - `winehq-stable`은 `/usr/bin/wine` 명령까지 만들어 준다. `wine-stable`만 설치하면 명령이 `/opt/wine-stable/bin/` 안에만 있으니, 반드시 `winehq-stable`로 설치한다.

## Step 2. A Wine environment just for KakaoTalk + DXVK

Make a separate Wine environment (prefix) for KakaoTalk at `~/.wine-kakao`. It won’t mix with other Windows programs, and backup or removal is one folder.

```bash
WINEPREFIX=~/.wine-kakao wineboot -u
```

> 카카오톡만을 위한 Wine 환경(prefix, 가상의 C 드라이브 폴더)을 `~/.wine-kakao`에 따로 만든다. 다른 윈도우 프로그램과 섞이지 않고, 백업과 삭제도 폴더 하나로 끝난다.

If a **wine-mono install** window pops up, click **Install**, and wait until the terminal prompt comes back.

> wine-mono 설치 창이 뜨면 설치를 누르고, 터미널 프롬프트가 돌아올 때까지 기다린다.

Then **install DXVK. Don’t skip this.** With Wine’s default graphics, the current KakaoTalk doesn’t update when you click. The screen only refreshes when you resize the window. DXVK fixes that. I hit exactly this problem, and DXVK is what solved it.

```bash
WINEPREFIX=~/.wine-kakao winetricks -q dxvk
```

> 이어서 DXVK를 반드시 설치한다. Wine 기본 그래픽 처리로는 최신 카카오톡이 클릭해도 화면이 안 바뀌고, 창 크기를 바꿔야만 갱신된다. DXVK를 넣으면 해결된다. 실제로 이 문제를 겪었고, DXVK로 해결했다.

Wine uses the Nanum fonts from step 1 automatically. Only if Korean shows up as boxes (□), also run:

```bash
WINEPREFIX=~/.wine-kakao winetricks -q cjkfonts
```

> 폰트는 1단계의 나눔 폰트를 Wine이 자동으로 쓴다. 한글이 네모(□)로 깨질 때만 추가로 실행한다.

## Step 3. Install KakaoTalk and log in

Download the **Windows** installer from [KakaoTalk’s official download page](https://www.kakaocorp.com/page/service/service/KakaoTalk) into `~/Downloads`. Don’t use installers from unofficial sites.

> 카카오톡 공식 다운로드 페이지에서 Windows용 설치 파일을 받아 `~/Downloads`에 저장한다. 비공식 사이트의 파일은 쓰지 않는다.

First, check the file name:

```bash
ls ~/Downloads | grep -i kakao
```

> 먼저 파일 이름을 확인한다.

If it’s `KakaoTalk_Setup.exe`, run the block below as is. If it’s different (for example `KakaoTalk_Setup (1).exe`), change the file name in the last line, wrapped in quotes.

```bash
cd ~/Downloads
WINEPREFIX=~/.wine-kakao LANG=ko_KR.UTF-8 wine KakaoTalk_Setup.exe
```

> 이름이 `KakaoTalk_Setup.exe`면 아래를 그대로, 다르면(예: `KakaoTalk_Setup (1).exe`) 마지막 줄의 파일 이름을 따옴표로 감싸 바꿔 실행한다.

- Don’t forget `WINEPREFIX=~/.wine-kakao`. Without it, KakaoTalk installs into `~/.wine` instead of its own folder.
- Go through the installer like on Windows: **Next → Install**. Keep the default path.
- When it finishes, KakaoTalk opens by itself and the terminal fills with `fixme:` logs. That’s normal. Log in, then **close the window**, and from now on start it with the step 4 script.

> - `WINEPREFIX=~/.wine-kakao`를 빠뜨리면 전용 폴더가 아니라 `~/.wine`에 설치되니 꼭 붙인다.
> - 설치 마법사는 윈도우와 같이 다음 → 설치로 진행하고, 경로는 기본값 그대로 둔다.
> - 설치가 끝나면 카카오톡이 자동으로 뜨고 터미널에 `fixme:` 로그가 쏟아진다. 정상이다. 로그인까지 한 뒤 창을 닫고, 4단계 스크립트로 다시 켠다.

**First login tips**

- Log in with your **Kakao account (email or phone number) + password**. QR login has failed for some people on Wine.
- KakaoTalk sees a new PC, so verify the device once on your phone.
- When it asks to create a desktop icon, choose **No**. We make the icon in step 6.

> 첫 로그인 요령
>
> - 카카오계정(이메일/전화번호) + 비밀번호로 로그인한다. QR 로그인은 Wine에서 실패 사례가 있다.
> - 새 PC로 인식되니 휴대폰 카카오톡으로 기기 인증을 한 번 한다.
> - 바탕화면 아이콘 생성은 아니오를 권장한다. 아이콘은 6단계에서 만든다.

## Step 4. A launcher script for Korean input

Make a launcher script, `~/.local/bin/kakaotalk`, that applies everything KakaoTalk needs on every start: Korean locale, IBus Korean input, and a fix for broken characters while composing Korean. From now on, always start KakaoTalk with this script.

> 카카오톡을 켤 때마다 필요한 설정(한국어 로케일, IBus 한글 입력 연결, 조합 글자 깨짐 방지)을 담은 실행 스크립트 `~/.local/bin/kakaotalk`을 만든다. 이후 모든 실행은 이 스크립트로 한다.

First, check **Settings → Keyboard → Input Sources** for **Korean (Hangul)**. If it’s missing, choose **+ Add Input Source → Korean → Korean (Hangul)**, then log out and back in.

> 먼저 설정 → 키보드 → 입력 소스에 한국어(Hangul)가 있는지 확인한다. 없으면 + 입력 소스 추가 → 한국어 → 한국어(Hangul)를 추가하고 로그아웃 후 다시 로그인한다.

Paste the block below **all the way to the last `chmod` line**.

```bash
mkdir -p ~/.local/bin
cat > ~/.local/bin/kakaotalk <<'EOF'
#!/bin/bash
# 카카오톡(Wine) 실행 스크립트
export WINEPREFIX="$HOME/.wine-kakao"
export LANG=ko_KR.UTF-8
export XMODIFIERS=@im=ibus        # IBus 한글 입력 연결
export WINEDLLOVERRIDES="msctf="  # 한글 조합 글자 깨짐 방지
export WINEDEBUG=-all             # 불필요한 로그 끄기

# 1순위: 설치 프로그램이 만든 시작 메뉴 바로가기 (업데이트로 경로가 바뀌어도 유지)
LNK="$WINEPREFIX/drive_c/users/$USER/AppData/Roaming/Microsoft/Windows/Start Menu/Programs/카카오톡.lnk"
if [ -f "$LNK" ]; then
  exec wine "C:\\users\\$USER\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\카카오톡.lnk"
fi

# 2순위: 실행 파일 직접 찾기
EXE=$(find "$WINEPREFIX/drive_c" \( -iname 'KakaoTalkUI.exe' -o -iname 'KakaoTalk.exe' \) 2>/dev/null | head -n1)
if [ -n "$EXE" ]; then
  exec wine "$EXE"
fi
notify-send "카카오톡" "카카오톡 설치를 찾지 못했습니다. 3단계 설치를 확인하세요."
EOF
chmod +x ~/.local/bin/kakaotalk
```

> 아래 블록을 마지막 `chmod` 줄까지 통째로 붙여 넣는다.

<details class="note">
<summary>In plain words: what does each line of the script do?</summary>
<p><code>WINEPREFIX</code> points Wine at KakaoTalk’s own folder. <code>LANG=ko_KR.UTF-8</code> makes KakaoTalk see a Korean system. <code>XMODIFIERS=@im=ibus</code> connects Ubuntu’s Korean keyboard (IBus) to the Windows app. <code>WINEDLLOVERRIDES="msctf="</code> turns off a Windows text-input component that breaks Korean letters while you type them. <code>WINEDEBUG=-all</code> silences Wine’s logs.</p>
<p>Then the script starts KakaoTalk through the Start Menu shortcut the installer made, so it keeps working even if an update moves the program. If that shortcut is missing, it searches for the program file instead.</p>
<p class="note-ko"><code>WINEPREFIX</code>는 Wine에게 카카오톡 전용 폴더를 알려 준다. <code>LANG=ko_KR.UTF-8</code>은 카카오톡이 한국어 시스템으로 보게 한다. <code>XMODIFIERS=@im=ibus</code>는 우분투의 한글 입력기(IBus)를 윈도우 앱에 연결한다. <code>WINEDLLOVERRIDES="msctf="</code>는 한글을 치는 도중 글자를 깨뜨리는 윈도우 입력 부품을 끈다. <code>WINEDEBUG=-all</code>은 Wine 로그를 끈다.</p>
<p class="note-ko">그다음 설치 프로그램이 만든 시작 메뉴 바로가기로 카카오톡을 켠다. 그래서 업데이트로 프로그램 위치가 바뀌어도 계속 동작한다. 바로가기가 없으면 실행 파일을 직접 찾는다.</p>
</details>

Run it. If the prompt comes right back, that’s normal (KakaoTalk starts its main program separately).

```bash
~/.local/bin/kakaotalk
```

> 실행한다. 프롬프트가 바로 돌아와도 정상이다(카카오톡이 본체를 따로 띄운다).

**Checklist**

- ☐ Switching between the Friends and Chats tabs changes instantly on click (if not, step 2 DXVK)
- ☐ Han/Eng or Shift+Space types Korean, and letters being composed show inside the input box
- ☐ Running it again while it’s open brings up the existing window instead of a new one

> 동작 확인 체크리스트
>
> - 친구 탭 ↔ 채팅 탭 전환이 클릭 즉시 바뀐다(안 되면 2단계 DXVK).
> - 한/영 키 또는 Shift+Space로 한글이 입력되고, 조합 중인 글자가 입력창 안에 보인다.
> - 이미 켜진 상태에서 다시 실행하면 새 창이 아니라 기존 창이 올라온다.

In the current (2026) KakaoTalk, the program isn’t `KakaoTalk.exe` anymore. It’s `AppData\Local\Programs\Kakao\KakaoTalk\bin\KakaoTalkUI.exe`. The script tries the installer’s Start Menu shortcut (`카카오톡.lnk`) first, so it keeps working even if the location changes.

> 최신 카카오톡(2026년)은 실행 파일이 `KakaoTalk.exe`가 아니라 `AppData\Local\Programs\Kakao\KakaoTalk\bin\KakaoTalkUI.exe`다. 스크립트는 설치 프로그램이 만든 시작 메뉴 바로가기(`카카오톡.lnk`)를 먼저 쓰기 때문에 위치가 바뀌어도 동작한다.

## Step 5. Fonts and screen size

**KakaoTalk font.** In KakaoTalk, go to **Settings (gear) → Display** and set the font to **Nanum Gothic** or **Nanum Barun Gothic**. It looks clean, close to Malgun Gothic on Windows.

> 카카오톡 글꼴. 카카오톡 설정(톱니바퀴) → 화면에서 글꼴을 나눔고딕 또는 나눔바른고딕으로 바꾸면 윈도우의 맑은 고딕과 비슷하게 깔끔해진다.

**Text and window too small (high-resolution screen).** Raise the screen scaling (DPI) in Wine’s settings:

```bash
WINEPREFIX=~/.wine-kakao winecfg
```

> 글자와 창이 너무 작을 때(고해상도 모니터)는 Wine 설정에서 화면 배율(DPI)을 올린다.

On the **Graphics** tab, change **Screen resolution** and click **Apply**:

| Monitor | Value | Same as Windows scaling |
| --- | --- | --- |
| FHD (1920×1080) | 96 (default) | 100% |
| QHD (2560×1440) | 120 | 125% |
| 4K (3840×2160) | 144–192 | 150–200% |

> 그래픽 탭 → 화면 해상도 값을 바꾸고 적용한다. (표: FHD는 96(기본, 윈도우 100%), QHD는 120(125%), 4K는 144~192(150~200%))

Quit KakaoTalk completely and start it again for the change to apply.

> 값을 바꾼 뒤에는 카카오톡을 완전히 종료하고 다시 실행해야 적용된다.

**Emoji.** Color emoji (Unicode emoji like 😀) show in black and white on Wine. Kakao’s own emoticons (stickers) are images, so they show normally.

> 이모티콘. 컬러 이모지(😀 같은 유니코드 이모지)는 Wine에서 흑백으로 보인다. 카카오 이모티콘(스티커)은 이미지라 정상 표시된다.

## Step 6. App menu icon, autostart, tray

**App menu and dock icon.** The block below finds KakaoTalk’s icon and registers it in the app menu. Right-click the dock icon and you also get a **카카오톡 완전 종료** (quit completely) item.

```bash
ICON=$(find ~/.local/share/icons -iname '*kakaotalk*.png' 2>/dev/null | sort -V | tail -n1)
[ -z "$ICON" ] && ICON=internet-chat
mkdir -p ~/.local/share/applications
cat > ~/.local/share/applications/kakaotalk.desktop <<EOF
[Desktop Entry]
Name=KakaoTalk
Name[ko]=카카오톡
Exec=$HOME/.local/bin/kakaotalk
Icon=$ICON
Terminal=false
Type=Application
Categories=Network;InstantMessaging;
StartupWMClass=kakaotalkui.exe
StartupNotify=true
Actions=Quit;

[Desktop Action Quit]
Name=카카오톡 완전 종료
Exec=env WINEPREFIX=$HOME/.wine-kakao wineserver -k
EOF
update-desktop-database ~/.local/share/applications 2>/dev/null
```

> 앱 메뉴·독 아이콘 만들기. 아래 블록은 카카오톡 아이콘을 찾아 앱 메뉴에 등록한다. 독 아이콘을 우클릭하면 카카오톡 완전 종료 메뉴도 생긴다.

Search for **카카오톡** in the app menu (Super key), run it, then right-click its dock icon → **Add to Favorites**. That’s the same as pinning to the Windows taskbar.

> 앱 메뉴(Super 키)에서 카카오톡을 검색해 실행한 뒤, 독의 아이콘을 우클릭 → 즐겨찾기에 추가하면 윈도우 작업 표시줄 고정과 같다.

If you also see an icon Wine created during install, delete it. That one skips the Korean input setup.

```bash
grep -rl '카카오톡.lnk' ~/.local/share/applications/wine 2>/dev/null | xargs -r rm -f
```

> Wine이 설치 때 자동으로 만든 아이콘이 따로 보이면, 한글 입력 설정이 빠진 아이콘이니 지운다.

**Autostart on login.** Copy the icon you just made into the autostart folder:

```bash
mkdir -p ~/.config/autostart
cp ~/.local/share/applications/kakaotalk.desktop ~/.config/autostart/
```

> 로그인 시 자동 시작. 위에서 만든 아이콘을 자동 시작 폴더에 복사한다.

KakaoTalk’s own **start with Windows** option doesn’t work on Linux, so use the method above, and turn on **auto login** in KakaoTalk instead. To stop autostarting, just delete `~/.config/autostart/kakaotalk.desktop`.

> 카카오톡 설정의 윈도우 시작 시 자동 실행 옵션은 리눅스에서 동작하지 않으니 위 방법을 쓰고, 대신 자동 로그인을 켜 둔다. 자동 시작을 끄려면 `~/.config/autostart/kakaotalk.desktop` 파일만 지우면 된다.

**Tray icon.** Ubuntu 24.04’s built-in **Ubuntu AppIndicators** extension shows the KakaoTalk icon on the right of the top bar. **Left-click** it to open the window. The window’s X button hides it to the tray, like on Windows.

- On Wine, the tray icon’s **right-click menu doesn’t appear**. To quit completely, right-click the dock icon → **카카오톡 완전 종료**.
- If there’s no tray icon at all, run `gnome-extensions enable ubuntu-appindicators@ubuntu.com`, then log out and back in.

> 트레이 아이콘. Ubuntu 24.04에 기본으로 켜져 있는 Ubuntu AppIndicators 확장이 상단바 오른쪽에 카카오톡 아이콘을 보여 준다. 아이콘을 왼쪽 클릭하면 창이 열린다. 창의 X 버튼은 윈도우와 같이 트레이로 숨긴다.
>
> - Wine에서는 트레이 아이콘의 우클릭 메뉴가 뜨지 않는다. 완전 종료는 독 아이콘 우클릭 → 카카오톡 완전 종료로 한다.
> - 트레이 아이콘이 아예 안 보이면 `gnome-extensions enable ubuntu-appindicators@ubuntu.com`을 실행한 뒤 로그아웃·로그인한다.

**New message alerts.** KakaoTalk shows its own popup in the corner of the screen. Change sound and preview in KakaoTalk’s **Settings → Notifications**, same as on Windows.

> 새 메시지 알림. 카카오톡 자체 팝업이 화면 구석에 뜨며, 소리·미리보기 설정은 카카오톡 설정 → 알림에서 윈도우와 똑같이 바꾼다.

## Step 7. Files, updates, backup

**Where received files go.** Inside Wine, your Ubuntu folders show up as the `Z:` drive. In KakaoTalk, set **Settings → Chats → File save location** to the path below, and received files go straight into your Ubuntu Downloads folder (check your username with `whoami` in the terminal).

```text
Z:\home\your-username\Downloads
```

> 받은 파일 저장 위치. Wine 안에서 우분투 폴더는 `Z:` 드라이브로 보인다. 카카오톡 설정 → 채팅 → 파일 저장 위치를 위처럼 바꾸면 받은 파일이 우분투 다운로드 폴더로 바로 들어온다(사용자이름은 터미널에서 `whoami`로 확인).

To find files you already received:

```bash
find ~/.wine-kakao ~/Documents -maxdepth 6 -type d -name '카카오톡 받은 파일' 2>/dev/null
```

> 이미 받은 파일을 찾을 때.

**Sending files.** The **+ → File** button in the chat window is the most reliable. Dragging files from the file manager into the chat usually works too. When it doesn’t, use the button.

> 파일 보내기. 채팅창의 + → 파일 버튼이 가장 확실하다. 파일 관리자에서 채팅창으로 끌어다 놓기도 대체로 되지만, 안 될 때는 버튼을 쓴다.

**Updating KakaoTalk.** KakaoTalk’s built-in auto-update has been reported to get stuck on Wine (only the “카카오톡 업데이트” window stays, and the app never opens). When that happens, quit KakaoTalk completely, then run the step 3 command again with the latest installer from the official site to **install over it**. Your chats and login stay, and the launcher script keeps working.

> 카카오톡 업데이트. 카카오톡 안의 자동 업데이트는 Wine에서 중간에 멈추는 사례가 보고돼 있다(“카카오톡 업데이트” 창만 남고 본체가 안 뜸). 그럴 때는 카카오톡을 완전 종료한 뒤, 공식 사이트의 최신 설치 파일로 3단계 명령을 다시 실행해 덮어 설치한다. 대화 기록과 로그인은 유지되고, 실행 스크립트도 그대로 쓴다.

**Updating Wine.** It updates along with Ubuntu (`sudo apt update && sudo apt upgrade`).

> Wine 업데이트. 우분투 업데이트(`sudo apt update && sudo apt upgrade`) 때 함께 올라간다.

**Backup and full removal.** Everything KakaoTalk-related lives in the one folder `~/.wine-kakao`.

```bash
# Backup (quit KakaoTalk first)
tar czf ~/kakao-backup-$(date +%Y%m%d).tar.gz -C ~ .wine-kakao

# Remove everything
rm -rf ~/.wine-kakao ~/.local/bin/kakaotalk \
  ~/.local/share/applications/kakaotalk.desktop ~/.config/autostart/kakaotalk.desktop
```

> 백업·완전 삭제. 카카오톡 관련 모든 것이 `~/.wine-kakao` 폴더 하나에 있다.

## Troubleshooting

Most problems go away if you **quit completely and start again with the script**:

```bash
WINEPREFIX=~/.wine-kakao wineserver -k; ~/.local/bin/kakaotalk
```

> 대부분의 문제는 완전 종료 후 스크립트로 다시 실행하면 풀린다.

### Problems I actually hit during setup

| Symptom | Cause | Fix |
| --- | --- | --- |
| “KakaoTalk.exe를 찾지 못했습니다” alert | The current KakaoTalk program is `KakaoTalkUI.exe`, installed under `AppData` | Overwrite with the step 4 script above |
| The alert keeps coming and the install search finds nothing | KakaoTalk isn’t installed yet | Run the step 3 install |
| Clicking doesn’t change the screen; it only redraws after resizing | Wine’s default graphics can’t handle KakaoTalk’s screen output | Install DXVK (step 2) and restart |
| `+x: command not found` | Only part of the block was pasted, so `chmod` got cut | Run `chmod +x ~/.local/bin/kakaotalk` |
| Only `>` appears after a command and it hangs | A quote (`'` or `"`) wasn’t closed | Ctrl+C, then paste the whole block again |
| Tons of `fixme:` logs in the terminal | Started without the script, so logs weren’t turned off | Safe to ignore. Use the script from now on |

> 표: 설치 단계에서 실제로 겪은 문제. 실행 파일을 못 찾는다는 알림은 최신 실행 파일이 `KakaoTalkUI.exe`라서(4단계 스크립트로 덮어쓰기), 알림이 계속 뜨고 검색도 비어 있으면 아직 미설치(3단계 설치), 클릭해도 화면이 안 바뀌면 Wine 기본 그래픽 한계(2단계 DXVK), `+x: command not found`는 블록 일부만 붙여 `chmod`가 빠진 것(`chmod` 다시 실행), `>`만 나오고 멈추면 따옴표가 안 닫힌 것(Ctrl+C 후 다시 붙여넣기), `fixme:` 로그 폭주는 스크립트 없이 실행해서(무시하고 이후 스크립트로 실행).

### Problems that can come up later

| Symptom | Cause | Fix |
| --- | --- | --- |
| Can’t type Korean at all | Didn’t start through the script, or no Korean input source | Start from the dock icon (step 6), check input sources (step 4) |
| Letters being composed show outside the input box or break | Old Wine, or the msctf issue | Check `wine --version` is 11.x and the script’s `msctf=` line |
| Korean shows as □□ | Fonts not detected | `winetricks -q cjkfonts` (step 2), set KakaoTalk font to Nanum Gothic |
| Window freezes black | KakaoTalk’s screen output stopped | Dock right-click → 완전 종료, then restart |
| Paste or closing windows stops working | After a GNOME restart, Wine is stuck to the old display session | Quit completely and restart |
| Only the update window stays, app never opens | Incremental update failed on Wine | Install over it with the latest installer (step 7) |
| No right-click menu on the tray icon | Wine limitation | Normal. Left-click to open, quit from the dock |
| `apt install` dependency errors | Conflict with old wine packages or another PPA | Recheck step 0 ②, run `sudo apt install wine-stable`, try again |

> 표: 사용 중 생길 수 있는 문제. 한글이 안 써지면 스크립트를 거쳤는지와 입력 소스 확인, 조합 글자가 깨지면 Wine 버전과 `msctf=` 줄 확인, □□로 깨지면 cjkfonts와 나눔고딕, 창이 까맣게 멈추거나 붙여넣기·창 닫기가 안 먹으면 완전 종료 후 재실행, 업데이트 창만 남으면 최신 설치 파일로 덮어 설치, 트레이 우클릭 메뉴가 없는 건 Wine 한계라 정상, apt 의존성 오류는 0단계 ② 재확인 후 `wine-stable` 설치.

**One screen of a dual-monitor setup freezes and the mouse cursor disappears.** Turn that monitor off and on again in **Settings → Displays**. That brought it back for me. If it keeps happening, next time try quitting only KakaoTalk first with `WINEPREFIX=~/.wine-kakao wineserver -k`, and see if that alone fixes it. If it does, the cause is on the KakaoTalk side and needs more work.

> 듀얼 모니터에서 한쪽 화면이 멈추고 마우스 커서가 사라질 때. 설정 → 디스플레이에서 그 모니터를 껐다 켜면 돌아온다(실제로 이 방법으로 복구됐다). 자주 반복되면 다음에 멈췄을 때 먼저 `WINEPREFIX=~/.wine-kakao wineserver -k`로 카카오톡만 종료해 보고, 그것만으로 풀리는지 확인한다. 풀리면 카카오톡 쪽 원인이라 추가 조치가 필요하다.

### Commands for when you don’t know the cause

```bash
echo "== Wine version =="; wine --version
echo "== KakaoTalk program =="; find ~/.wine-kakao/drive_c -iname '*kakao*.exe' 2>/dev/null
echo "== Running processes =="; pgrep -af -i kakao
```

> 원인을 모를 때 확인 명령. Wine 버전, 카카오톡 실행 파일 위치, 실행 중인 프로세스를 한 번에 본다.

Still stuck? On the login screen, click the gear at the bottom right and log in with the **Ubuntu on Xorg** session. That avoids Wayland-related problems.

> 그래도 안 되면 로그인 화면 오른쪽 아래 톱니바퀴에서 Ubuntu on Xorg 세션으로 로그인해 본다. Wayland 관련 문제를 피할 수 있다.

## What’s different from Windows, and alternatives

Everyday chatting, files, photos, emoticons and notifications work almost the same as on Windows. These don’t, because of Wine’s limits:

- **Voice and video calls (보이스톡, 페이스톡):** often unstable. Use your phone for calls.
- **Unicode emoji:** shown in black and white.
- **Tray right-click menu:** doesn’t appear (quit from the dock).
- **QR login:** has failed for some people. Account + password login is safer.

> 일상적인 채팅·파일·사진·이모티콘·알림은 윈도우와 거의 같게 쓸 수 있지만, 아래는 Wine 한계로 차이가 난다.
>
> - 보이스톡·페이스톡(음성·영상 통화): 안정적으로 동작하지 않는 경우가 많다. 통화는 휴대폰으로 하자.
> - 유니코드 이모지: 흑백으로 표시된다.
> - 트레이 우클릭 메뉴: 뜨지 않는다(종료는 독 우클릭).
> - QR 로그인: 실패 사례가 있어서 계정·비밀번호 로그인을 권장한다.

| Option | Good | Not so good | When |
| --- | --- | --- | --- |
| WineHQ + own prefix (this post) | Many confirmed cases on Ubuntu 24.04, simple structure | Needs terminal work | Default |
| [Bottles](https://linuxcapable.com/how-to-install-bottles-on-ubuntu-linux/) (Flatpak GUI) | Manage everything with the mouse | Sandbox needs permission setup for the Downloads folder | If the terminal feels like too much |
| [KakaoTalk on Wine](https://chaotic-ground.github.io/kakaotalk-on-wine/) (patched Wine Flatpak + GNOME extension) | Patches for emoji, tray menu, screenshot paste and more | Only confirmed on Fedora 43 / GNOME 49. Not confirmed on Ubuntu 24.04 (GNOME 46) | Not recommended for now |
| VirtualBox + Windows | Fully compatible, calls included | Windows license, heavy on RAM and disk | When you really need calls |

> 표: 대안 비교. 이 글의 방법(WineHQ + 전용 환경)이 기본이다. 터미널이 부담되면 Bottles, 패치된 “카카오톡 on Wine”은 아직 Ubuntu 24.04에서 확인되지 않아 지금은 비권장, 통화가 꼭 필요하면 VirtualBox + 윈도우.

## Sources

- [Ubuntu 24.04 카카오톡 설치 (velog, 2026-07)](https://velog.io/@_ibluesna19/Ubuntu-24.04-%EB%A6%AC%EB%88%85%EC%8A%A4%EC%97%90-%EC%B9%B4%EC%B9%B4%EC%98%A4%ED%86%A1-%EC%84%A4%EC%B9%98)
- [KakaoTalk on Linux (Wine) launcher — Ubuntu GNOME, Wine 11, IBus](https://github.com/ahhyun1217/kakaotalk)
- [Wine 11.0 install guide (UbuntuHandbook, 2026-01)](https://ubuntuhandbook.org/index.php/2026/01/wine-11-0-released-how-to-install/)
- [KakaoTalk on Wine](https://chaotic-ground.github.io/kakaotalk-on-wine/) · [install docs](https://chaotic-ground.github.io/kakaotalk-on-wine/설치.html)
- [Wine version and Korean composition issue (다모앙)](https://damoang.net/linux/485)
- [KakaoTalk official download](https://www.kakaocorp.com/page/service/service/KakaoTalk)
