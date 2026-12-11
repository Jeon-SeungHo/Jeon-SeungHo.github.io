---
title: "ROS ROYCE Retrospective #6: From Python to C++ on a Jetson"
date: 2026-12-11 09:00:00 +0900
description: "Our mentor said one person should rewrite everything in C++. I was that person. What the final node looks like, why it was faster, and the parts I would still fix."
tags: [retrospective, cpp, ros2, tensorrt, jetson]
series: ROS ROYCE Retrospective
series_part: 6
category: projects
---

## “One person should try C++”

At our second mentoring session, on February 10, our mentor said something that stuck: in the industry, this kind of code runs in C++, so one person on the team should try rewriting the Python version and compare the two. Start with the part that runs the models, then bring the rest over step by step.

> 2월 10일 두 번째 멘토링에서 멘토님이 한 말이 머리에 남았다. 현업에서는 이런 코드가 C++로 돈다. 그러니 팀에서 한 명은 파이썬 버전을 C++로 다시 짜서 둘을 비교해 봐라. 모델을 돌리는 부분부터 시작해서, 나머지는 단계적으로 옮겨라.

I was that one person. Over the Lunar New Year break I wrote the design down, and from February 19, the day the engines finally built on the Jetson, I started building the C++ node for real.

> 그 한 명이 나였다. 설 연휴 동안 설계를 문서로 적었고, 엔진이 마침내 Jetson에서 빌드된 2월 19일부터 C++ 노드를 본격적으로 만들기 시작했다.

As I said in Part 1, I wrote this code with Claude as a pair programmer. So this post isn’t about typing. It’s about the decisions: what the node does, why each piece is shaped the way it is, and where I cut corners.

> 1편에서 말했듯이, 이 코드는 Claude를 페어 프로그래머 삼아 짰다. 그래서 이 글은 타이핑 이야기가 아니다. 결정에 대한 이야기다. 노드가 무엇을 하는지, 각 부분이 왜 그런 모양인지, 그리고 어디서 타협했는지.

## The whole system is one loop

After Part 5, I already knew one thing: keep everything in one node. The final C++ node, `autonomous_rc_node`, goes further. It’s one node, one thread, one loop. Each pass through the loop handles exactly one frame:

<figure class="diagram">
<img src="/assets/img/posts/python-to-cpp-on-a-jetson/main-loop.svg" alt="The C++ node runs eight steps per frame in one loop">
<figcaption><strong>Every frame, the same eight steps.</strong> The red box is the part I’d fix first.</figcaption>
</figure>

> 5편 이후로 한 가지는 확실했다. 전부 노드 하나에 둔다. 최종 C++ 노드 `autonomous_rc_node`는 거기서 더 나간다. 노드 하나, 스레드 하나, 루프 하나. 루프를 한 바퀴 돌 때마다 정확히 프레임 하나를 처리한다.

No threads to coordinate, no queues, no locks. When something went wrong, I could read the loop top to bottom and know exactly what had run before it. For a first C++ project with a deadline, that mattered more than squeezing out the last few milliseconds.

> 조율할 스레드도, 큐도, 락도 없다. 뭔가 잘못되면 루프를 위에서 아래로 읽기만 하면 그 전에 뭐가 돌았는지 정확히 알 수 있었다. 마감이 있는 첫 C++ 프로젝트에서는 마지막 몇 ms를 짜내는 것보다 그게 더 중요했다.

## The pieces I can explain line by line

**1. Running the engines: allocate once, reuse forever.** The `TrtEngine` class reserves all its GPU memory once, when it starts. Every frame after that just overwrites the same buffers. Allocating memory is slow, so you don’t want to do it 8 times a second. The host-side buffers are pinned memory, which makes copying between the CPU and GPU faster.

> 1. 엔진 돌리기: 한 번 할당하고 계속 재사용. `TrtEngine` 클래스는 시작할 때 GPU 메모리를 한 번에 전부 잡아 둔다. 그 뒤로는 매 프레임 같은 버퍼를 덮어쓰기만 한다. 메모리 할당은 느리니까 1초에 8번씩 할 일이 아니다. CPU 쪽 버퍼는 pinned memory라서 CPU와 GPU 사이 복사가 더 빠르다.

<details class="note">
<summary>In plain words: what is pinned memory?</summary>
<p>Normally the operating system can move your program’s memory around, or even swap it to disk. So before the GPU can copy data from it, the data first gets copied into a temporary “locked” area. <strong>Pinned memory</strong> is memory you lock in place from the start. The GPU can read it directly, so you skip that extra copy on every frame.</p>
<p class="note-ko">보통 운영체제는 프로그램의 메모리를 이리저리 옮기거나 디스크로 내보내기도 한다. 그래서 GPU가 거기서 데이터를 복사하려면, 먼저 임시 “고정” 공간으로 한 번 더 복사해야 한다. pinned memory는 처음부터 제자리에 고정해 둔 메모리다. GPU가 바로 읽을 수 있으니, 매 프레임 그 추가 복사를 건너뛴다.</p>
</details>

**2. No cv_bridge.** The usual way to send an OpenCV image as a ROS message is a library called cv_bridge. But ROS’s cv_bridge was built against a different OpenCV than the one in JetPack, and the two clashed. So the node fills in the `sensor_msgs/Image` message by hand: width, height, encoding, then one `memcpy` of the pixel bytes. A few lines of code instead of a dependency fight.

> 2. cv_bridge 없음. OpenCV 이미지를 ROS 메시지로 보내는 보통의 방법은 cv_bridge라는 라이브러리다. 그런데 ROS의 cv_bridge는 JetPack에 든 것과 다른 OpenCV에 맞춰 빌드돼 있어서 둘이 충돌했다. 그래서 노드에서 `sensor_msgs/Image` 메시지를 직접 채운다. 가로, 세로, 인코딩, 그리고 픽셀 바이트를 `memcpy` 한 번. 의존성 싸움 대신 코드 몇 줄.

**3. Motors through plain files.** Instead of a GPIO library, the node writes straight to Linux’s sysfs files: a `1` or `0` into a GPIO pin’s `value` file for direction, a number into a PWM `duty_cycle` file for speed. No wrapper in between, so I always knew exactly what the motor was being told.

> 3. 평범한 파일로 모터 제어. GPIO 라이브러리 대신 리눅스의 sysfs 파일에 바로 쓴다. 방향은 GPIO 핀의 `value` 파일에 `1`이나 `0`, 속도는 PWM `duty_cycle` 파일에 숫자. 중간에 감싸는 층이 없으니 모터가 지금 무슨 명령을 받고 있는지 항상 정확히 알 수 있었다.

**4. Staying a ROS 2 node without blocking.** ROS 2 needs a moment every so often to handle its own messages. The usual `rclcpp::spin()` never returns. It takes over the thread forever, which would freeze our video loop. So at the end of every loop pass, the node calls `spin_some()`: “handle whatever ROS work is waiting, then give the thread back.”

> 4. 루프를 막지 않고 ROS 2 노드로 남기. ROS 2는 자기 메시지를 처리할 시간이 가끔씩 필요하다. 보통 쓰는 `rclcpp::spin()`은 영원히 안 돌아온다. 스레드를 통째로 가져가 버려서 영상 루프가 멈춘다. 그래서 루프가 한 바퀴 끝날 때마다 `spin_some()`을 부른다. “밀려 있는 ROS 일만 처리하고 스레드를 돌려줘.”

<details class="note">
<summary>In plain words: spin vs. spin_some</summary>
<p><code>spin()</code> is like a receptionist who sits at the desk forever, waiting for calls. If that receptionist is also supposed to drive the car, the car never moves.</p>
<p><code>spin_some()</code> is the receptionist checking the voicemail once, answering what’s there, and going back to driving. Our loop does that once per frame.</p>
<p class="note-ko"><code>spin()</code>은 하루 종일 책상에 앉아 전화만 기다리는 안내원 같다. 그 안내원이 운전까지 해야 한다면, 차는 영원히 안 움직인다.</p>
<p class="note-ko"><code>spin_some()</code>은 안내원이 음성 메시지를 한 번 확인하고, 있는 것만 답하고, 다시 운전하러 가는 것이다. 우리 루프는 프레임마다 그걸 한 번 한다.</p>
</details>

## Did it get faster?

<figure class="diagram">
<img src="/assets/img/posts/python-to-cpp-on-a-jetson/python-vs-cpp.svg" alt="Python versus C++ node on the Xavier">
<figcaption><strong>Same engines, same Jetson, Python vs. C++.</strong> Both already used IPM instead of the depth model.</figcaption>
</figure>

> 같은 엔진, 같은 Jetson, 파이썬 대 C++. 둘 다 이미 깊이 모델 대신 IPM을 쓰는 버전이다.

The detector went from 67.0 to 47.3 ms, the lane model from 71.7 to 45.6 ms, and the whole loop from 6.31 to 8.55 FPS on average, between 8.14 and 10.5 at the extremes.

> 탐지는 67.0에서 47.3ms, 차선 모델은 71.7에서 45.6ms, 루프 전체는 평균 6.31에서 8.55 FPS가 됐다. 최저 8.14, 최고 10.5.

Here’s the honest part: the engines were exactly the same files. So the 20-odd milliseconds per model came from everything around the engine call: getting data in and out, converting it, and the Python layer itself. Which slice saved how much, I can’t tell you. Our mentor told us to measure each stage separately, and for this step I didn’t. That’s the first thing I’d add.

> 솔직한 부분은 이거다. 엔진은 완전히 같은 파일이었다. 그러니 모델마다 줄어든 20ms 남짓은 엔진 호출을 둘러싼 모든 것에서 나왔다. 데이터를 넣고 빼는 것, 변환하는 것, 그리고 파이썬 층 자체. 어느 조각에서 얼마나 줄었는지는 말할 수 없다. 멘토님이 단계마다 따로 재 보라고 했는데, 이 단계에서는 그러지 않았다. 다시 한다면 제일 먼저 넣을 부분이다.

## The design on paper vs. the code that shipped

My holiday design document was more ambitious than what I shipped. Side by side:

| | Design doc (February holiday) | Shipped code (February 26) |
| --- | --- | --- |
| Threads | ROS on the main thread, video and inference on a worker thread | One thread, `spin_some()` once per frame |
| Models | Run in parallel | Run one after another |
| Servo | Non-blocking | Blocking: the loop waits during each steering pulse |
| Motor files | Opened once and kept open | Opened and closed on every write |

> 표: 설계 문서(설 연휴) 대 실제 올린 코드(2월 26일). 스레드는 “메인은 ROS, 워커가 영상·추론”에서 “스레드 하나 + 프레임마다 spin_some”으로, 모델은 병렬에서 순차로, 서보는 논블로킹에서 블로킹(조향 펄스 동안 루프가 기다림)으로, 모터 파일은 “한 번 열어 두기”에서 “쓸 때마다 열고 닫기”로.

Every row moved toward simpler. Some of that was the deadline. Some of it was learning: after Part 5, I trusted “one simple path” more than “clever and parallel.” But the servo row is a real trade-off, and it deserves its own section.

> 모든 줄이 더 단순한 쪽으로 움직였다. 일부는 마감 때문이었다. 일부는 배운 것 때문이었다. 5편 이후로 나는 “영리하고 병렬적인 것”보다 “단순한 한 줄기”를 더 믿게 됐다. 하지만 서보 줄은 진짜 트레이드오프라서 따로 이야기할 만하다.

## What I would still fix

**The steering pauses the whole car.** Our continuous servo is steered by time: spin left for 0.18 seconds, and so on. In the shipped code, that wait happens inside the main loop with `sleep_for`. So whenever the steering step changes, nothing else runs, for up to 0.45 seconds on the longest pulse. No new frames, no detection. On a stand in front of a monitor, you barely notice. On a real road, half a second of blindness is the kind of bug that matters. The fix is the one my own design document already described: move the servo timing off the main loop.

> 조향이 차 전체를 멈춘다. 우리 연속 회전 서보는 시간으로 조향한다. 왼쪽으로 0.18초 돌리기, 이런 식이다. 실제 올린 코드에서는 그 기다림이 메인 루프 안에서 `sleep_for`로 일어난다. 그래서 조향 단계가 바뀔 때마다, 가장 긴 펄스 기준 최대 0.45초 동안 아무것도 안 돈다. 새 프레임도, 탐지도 없다. 모니터 앞 받침대 위에서는 거의 티가 안 난다. 실제 도로였다면, 0.5초 동안 눈을 감는 건 정말 중요한 종류의 버그다. 해결책은 내 설계 문서에 이미 적혀 있던 그대로다. 서보 타이밍을 메인 루프 밖으로 빼는 것.

**A safety rule that only exists on paper.** Our driving rules list “communication lost → STOP” as the top rule. In the code, the flag that checks it is hard-wired to “OK.” The rule is there in the logic, but nothing ever trips it. A real watchdog, stopping if no fresh frame arrives within a time limit, would make it real.

> 문서에만 있는 안전 규칙. 우리 주행 규칙은 “통신 끊김 → STOP”을 1순위로 적어 두었다. 그런데 코드에서 그걸 확인하는 값이 “정상”으로 고정돼 있다. 규칙은 로직에 있지만, 아무것도 그걸 작동시키지 않는다. 정해진 시간 안에 새 프레임이 안 오면 멈추는 진짜 워치독이 있어야 이 규칙이 진짜가 된다.

**A comment that says one thing while the code does another.** The image publisher’s comment says it uses best-effort delivery (what most image viewers expect). The code actually sets reliable delivery. Small, but it’s exactly the kind of mismatch that wastes an afternoon later.

> 주석과 코드가 다른 곳. 이미지 발행부 주석에는 best-effort 전송(대부분의 이미지 뷰어가 기대하는 방식)이라고 적혀 있다. 실제 코드는 reliable 전송으로 설정돼 있다. 사소하지만, 나중에 오후 한나절을 날리게 만드는 딱 그런 종류의 불일치다.

**A later cleanup that broke the build.** A few weeks after the demo, I tried to speed up the motor code by keeping its files open. That commit cut out part of the motor implementation, so the latest version of the repo doesn’t compile. The version that ran in the demo is still in the history (commit `e4a4251`). Restoring it is on my list before I link the repo anywhere important.

> 나중에 정리하다가 빌드를 깨뜨림. 시연 몇 주 뒤, 모터 파일을 열어 둔 채로 써서 모터 코드를 빠르게 하려고 했다. 그 커밋이 모터 구현 일부를 잘라 먹어서, 지금 저장소 최신 버전은 컴파일이 안 된다. 시연에서 실제로 돈 버전은 기록에 그대로 있다(커밋 `e4a4251`). 저장소를 중요한 곳에 링크하기 전에 복구할 목록에 올려 두었다.

## What I took away

- **Start simple, then earn the complexity.** One thread and one loop got us from 6.31 to 8.55 FPS and stayed debuggable. Parallelism can come later, once you know exactly where the time goes.
- **Most of “C++ is faster” is about what happens around the work.** The engines didn’t change. The memory handling and conversions around them did.
- **Write down the shortcuts.** Blocking servo, hard-wired safety flag, a misleading comment. None of them broke the demo, and all of them would bite later. Knowing where they are is half of fixing them.

> - 단순하게 시작하고, 복잡함은 필요할 때 얻자. 스레드 하나, 루프 하나로 6.31에서 8.55 FPS까지 갔고, 디버깅도 쉬웠다. 병렬화는 시간이 정확히 어디서 새는지 안 다음에 해도 된다.
> - “C++이 빠르다”의 대부분은 일 자체가 아니라 그 주변에서 일어난다. 엔진은 안 바뀌었다. 엔진을 둘러싼 메모리 처리와 변환이 바뀌었다.
> - 타협한 곳은 적어 두자. 블로킹 서보, 고정된 안전 플래그, 헷갈리는 주석. 시연을 망친 건 하나도 없지만, 전부 나중에 문제가 될 것들이다. 어디 있는지 아는 게 고치는 일의 절반이다.

## Next up

One more speedup is left in the table from Part 1: 4.75 to 6.31 FPS, from deleting a whole neural network and replacing it with one line of geometry. Part 7 is that story, and the retrospective for the whole project.

> 1편 표에 남은 속도 향상이 하나 더 있다. 신경망 하나를 통째로 지우고 기하학 한 줄로 바꿔서 얻은 4.75 → 6.31 FPS. 7편은 그 이야기이자, 프로젝트 전체의 회고다.
