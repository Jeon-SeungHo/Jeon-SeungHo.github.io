---
title: "ROS ROYCE Retrospective #5: ROS 2 Made It 60x Slower"
date: 2026-12-10 09:00:00 +0900
description: "We split our models into separate ROS 2 nodes, the textbook way. Lane segmentation went from 50 ms to 3,000 ms. What we suspected first, what it actually was, and why one boring node won."
tags: [retrospective, ros2, latency, python]
series: ROS ROYCE Retrospective
series_part: 5
category: projects
---

## Back to February 12

This post goes back a week, before the Jetson and the engines. Our models were still plain PyTorch files, running on our development machine. And my job, with a teammate, was to put them into ROS 2.

> 이번 편은 Jetson과 엔진 이야기보다 일주일 전으로 돌아간다. 모델은 아직 평범한 PyTorch 파일이었고, 개발용 컴퓨터에서 돌고 있었다. 그리고 팀원 한 명과 내가 맡은 일은 이걸 ROS 2에 올리는 것이었다.

On their own, the models were quick:

```text
Detector    20 ms
Lane seg    30 ms
Depth       80 ms
```

> 모델 단독으로는 빨랐다. 탐지 20ms, 차선 세그 30ms, 깊이 80ms.

## The textbook design

ROS 2 is built around nodes: small programs that each do one job and talk through topics. So the “proper” design looked obvious. One node per model. A video node publishes each frame. The detector, lane, and depth nodes each subscribe, run their model, and publish results. Three models, side by side, in parallel. It should be faster, or at least the same.

> ROS 2는 노드를 중심으로 짜여 있다. 각자 한 가지 일만 하고 토픽으로 대화하는 작은 프로그램들. 그래서 “제대로 된” 설계는 뻔해 보였다. 모델 하나에 노드 하나. 영상 노드가 프레임을 발행하면, 탐지·차선·깊이 노드가 각자 구독해서 모델을 돌리고 결과를 발행한다. 모델 세 개가 나란히, 병렬로. 더 빨라지거나, 최소한 같아야 했다.

```text
Expected: about the same speed, maybe faster
Got:      detector 300–400 ms, lane seg 2,500–3,000 ms, depth 150–200 ms
```

> 기대: 속도는 비슷하거나 더 빠름. 현실: 탐지 300~400ms, 차선 세그 2,500~3,000ms, 깊이 150~200ms.

We had only wrapped the same models in ROS. And the lane model went from 30 ms to 3 seconds. A car that sees the lane once every three seconds isn’t driving. It’s guessing.

> 같은 모델을 ROS로 감싸기만 했다. 그런데 차선 모델이 30ms에서 3초가 됐다. 3초에 한 번 차선을 보는 차는 운전하는 게 아니다. 찍는 거다.

<details class="note">
<summary>In plain words: nodes, topics, executors</summary>
<p>A <strong>node</strong> is one small program in a ROS 2 system. Nodes talk by <strong>publishing</strong> messages to a named <strong>topic</strong> and <strong>subscribing</strong> to topics they care about. A message can be a word like “STOP,” a number, or a whole image.</p>
<p>An <strong>executor</strong> decides when each node’s code runs. A single-threaded executor runs callbacks one at a time. A multi-threaded executor runs several at once.</p>
<p class="note-ko">노드는 ROS 2 시스템 안의 작은 프로그램 하나다. 노드끼리는 이름 붙은 토픽에 메시지를 발행하고, 관심 있는 토픽을 구독해서 대화한다. 메시지는 “STOP” 같은 단어일 수도, 숫자일 수도, 이미지 한 장일 수도 있다.</p>
<p class="note-ko">executor는 각 노드의 코드를 언제 돌릴지 정한다. 싱글 스레드 executor는 콜백을 하나씩 돌리고, 멀티 스레드 executor는 여러 개를 동시에 돌린다.</p>
</details>

## Suspect #1: parallel models fighting over one GPU

My first guess was the GPU. We used a multi-threaded executor, so all three models ran at the same time. But there was only one GPU. Three models taking turns on it should be slower than one at a time, right?

> 첫 번째 용의자는 GPU였다. 멀티 스레드 executor를 썼으니 모델 세 개가 동시에 돌았다. 그런데 GPU는 하나뿐이었다. 세 모델이 GPU 하나를 번갈아 쓰면 하나씩 돌리는 것보다 느릴 테니까.

So we switched to running them one after another. It barely changed anything. Whatever was eating those seconds, it wasn’t parallelism.

> 그래서 하나씩 차례로 돌리게 바꿨다. 거의 아무것도 안 바뀌었다. 그 몇 초를 잡아먹는 게 뭐든, 병렬 처리는 아니었다.

## Suspect #2: the messages themselves

Then we looked at what was actually moving between nodes. Every frame, the video node sent the same full image to three different nodes. That’s three copies of a large message, every frame, each one packed up, sent through the ROS 2 middleware, and unpacked again on the other side, in Python.

> 그다음 노드 사이에 실제로 뭐가 오가는지 봤다. 매 프레임, 영상 노드가 같은 이미지 전체를 세 노드에 보내고 있었다. 큰 메시지가 매 프레임 세 번 복사되고, 하나하나 포장돼서 ROS 2 미들웨어를 통과하고, 반대편에서 다시 풀린다. 전부 파이썬으로.

How big is “large”? For example, one Full HD (1920 × 1080) color frame is 1920 × 1080 pixels × 3 colors = about 6.2 MB. Send it to three nodes and that’s about 19 MB per frame, before anyone has run a single model.

> “크다”는 게 얼마나 큰가? 예를 들어 풀HD(1920 × 1080) 컬러 프레임 하나는 1920 × 1080 픽셀 × 3색 = 약 6.2MB다. 세 노드에 보내면 프레임마다 약 19MB. 모델은 아직 하나도 안 돌았는데.

So the test was simple: put all three models back into one node. The frame gets read once and stays in memory. The models run one after another inside the same program. Only the small results leave the node.

> 그래서 실험은 단순했다. 모델 세 개를 다시 노드 하나에 넣는다. 프레임은 한 번만 읽고 메모리에 그대로 둔다. 모델은 같은 프로그램 안에서 차례로 돈다. 노드 밖으로 나가는 건 작은 결과뿐이다.

<figure class="diagram">
<img src="/assets/img/posts/ros2-made-it-60x-slower/nodes-before-after.svg" alt="Before: video sent to three model nodes. After: all three models in one node">
<figcaption><strong>Same three models, two designs.</strong> The orange arrows are the expensive part.</figcaption>
</figure>

## The result

<figure class="diagram">
<img src="/assets/img/posts/ros2-made-it-60x-slower/split-vs-merged.svg" alt="Time per frame with three nodes versus one node">
<figcaption><strong>Time per frame, split vs. merged.</strong> Lane segmentation: 3,000 ms → 50 ms.</figcaption>
</figure>

> 프레임당 시간, 분할 대 통합. 차선 세그멘테이션은 3,000ms에서 50ms가 됐다.

Lane segmentation went from 3,000 ms to 50 ms. Sixty times faster, from changing nothing about the model. The detector went from 120 to 70 ms, and depth from 170 to 150 ms. The 3 seconds had never been the model. It was the cost of moving data around.

> 차선 세그멘테이션이 3,000ms에서 50ms가 됐다. 모델은 하나도 안 바꿨는데 60배 빨라졌다. 탐지는 120에서 70ms, 깊이는 170에서 150ms. 그 3초는 처음부터 모델이 아니었다. 데이터를 옮기는 비용이었다.

Why did the lane node suffer the most? Honestly, I never profiled it closely enough to say for sure. We had the answer that mattered, one node, and we moved on. My best guess is that its messages were the heaviest to pack and unpack in Python. If I did it again, I would time each piece separately: sending, receiving, converting, inferring. That would turn “I think” into “I measured.”

> 왜 차선 노드가 제일 크게 당했을까? 솔직히 확실히 말할 만큼 자세히 측정하지는 못했다. 중요한 답(노드 하나)은 이미 나왔고, 우리는 다음으로 넘어갔다. 내 추측은 이 노드의 메시지가 파이썬에서 포장하고 푸는 데 가장 무거웠다는 것이다. 다시 한다면 보내기, 받기, 변환, 추론을 각각 따로 재겠다. 그래야 “아마도”가 “쟀더니”가 된다.

<details class="note">
<summary>In plain words: why is sending an image so expensive?</summary>
<p>Inside one program, passing an image to the next function is almost free. You just hand over its address in memory.</p>
<p>Between two nodes, the image has to leave one program and arrive in another. So it gets copied into a message, serialized (turned into a stream of bytes), pushed through the middleware, then copied and rebuilt on the other side. For a 6 MB image, in Python, every one of those steps costs real time. Do it three times per frame and it adds up fast.</p>
<p class="note-ko">한 프로그램 안에서는 이미지를 다음 함수에 넘기는 게 거의 공짜다. 메모리 주소만 건네면 된다.</p>
<p class="note-ko">노드 두 개 사이에서는 이미지가 한 프로그램을 떠나 다른 프로그램에 도착해야 한다. 그래서 메시지에 복사되고, 직렬화(바이트 흐름으로 변환)되고, 미들웨어를 통과하고, 반대편에서 다시 복사돼 조립된다. 6MB짜리 이미지를 파이썬으로 다루면 이 단계 하나하나에 진짜 시간이 든다. 프레임마다 세 번씩 하면 순식간에 쌓인다.</p>
</details>

## So why use ROS 2 at all?

Fair question. If one node is faster, why not drop ROS 2 entirely? Our mentor had actually hinted at this from the start: just put the models in one node, one after another, and you’ll understand ROS 2 better than by splitting everything. He was right.

> 당연한 질문이다. 노드 하나가 더 빠르면, ROS 2를 아예 빼면 되지 않나? 사실 멘토님이 처음부터 이걸 넌지시 말해 줬었다. 모델을 그냥 한 노드에 차례로 넣어 봐라, 전부 쪼개는 것보다 ROS 2를 더 잘 이해하게 될 거다. 그 말이 맞았다.

The conclusion we wrote in our midterm report: ROS 2 doesn’t make anything faster by itself. What it gives you is structure. A standard way to publish results, inspect them from the command line, record them, and later split off a camera or motor node when it’s actually worth it. In the final system, the node publishes just two things: the current state (`STOP`, `SLOW`, `DRIVE`) and the camera frame for monitoring. Everything heavy stays inside.

> 중간발표에 우리가 적은 결론은 이랬다. ROS 2는 그 자체로 뭔가를 빠르게 만들어 주지 않는다. ROS 2가 주는 건 구조다. 결과를 발행하고, 명령줄에서 들여다보고, 기록하고, 나중에 정말 가치가 있을 때 카메라나 모터 노드를 따로 떼어 내는 표준 방식. 최종 시스템에서 노드는 딱 두 가지만 발행한다. 현재 상태(`STOP`, `SLOW`, `DRIVE`)와 모니터링용 카메라 프레임. 무거운 건 전부 안에 둔다.

## What I took away

- **Splitting a system has a price.** Every boundary between nodes is a copy. Split where the data is small, not where the code looks tidy.
- **Test your first guess, then let it go.** We were sure it was the GPU. One quick experiment said no, and that freed us to look at the messages.
- **Time each piece, not just the total.** We found the fix, but not the exact cause. Next time I’d measure sending, receiving and inference separately from day one.

> - 시스템을 쪼개는 데는 값이 든다. 노드 사이 경계마다 복사가 생긴다. 코드가 깔끔해 보이는 곳이 아니라, 데이터가 작은 곳에서 쪼개자.
> - 첫 번째 추측은 검증하고, 아니면 놓아주자. 우리는 GPU 탓이라고 확신했다. 실험 한 번이 아니라고 했고, 덕분에 메시지 쪽을 볼 수 있었다.
> - 전체 시간만 말고 조각마다 시간을 재자. 해결책은 찾았지만 정확한 원인은 못 찾았다. 다음엔 첫날부터 보내기, 받기, 추론을 따로 재겠다.

## Next up

One node in Python worked. But Python itself was still costing us time on every frame, and our mentor’s other advice was still on the table: have one person rewrite the whole thing in C++. I was that person. Part 6.

> 파이썬 노드 하나는 통했다. 하지만 파이썬 자체가 여전히 매 프레임 시간을 잡아먹고 있었고, 멘토님의 또 다른 조언이 남아 있었다. 한 명이 전체를 C++로 다시 짜 봐라. 그 한 명이 나였다. 6편 이야기다.
