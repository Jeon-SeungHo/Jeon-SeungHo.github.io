---
title: "ROS ROYCE Retrospective #7: Throwing Away the Depth Model"
date: 2026-12-14 09:00:00 +0900
description: "The slowest model in our pipeline was the one measuring distance. One line of high-school trigonometry replaced it. Plus the retrospective for the whole project: what worked, what didn’t, and what I’d do differently."
tags: [retrospective, ipm, depth, jetson]
series: ROS ROYCE Retrospective
series_part: 7
category: projects
---

## The heaviest model in the car

Back in Part 1, we needed distance. STOP when a car is close, SLOW when it’s a bit farther. With one camera, the usual answer is a monocular depth model, so we used Depth Anything V2 Small.

> 1편에서 우리에겐 거리가 필요했다. 차가 가까우면 STOP, 조금 멀면 SLOW. 카메라가 하나라면 보통의 답은 단안 깊이 추정 모델이다. 그래서 Depth Anything V2 Small을 썼다.

By the time everything ran as TensorRT engines on the Jetson, the per-model numbers looked like this:

```text
Detector   67.0 ms
Lane seg   65.0 ms
Depth     192.4 ms   ← the heaviest by far
```

> Jetson에서 전부 TensorRT 엔진으로 돌게 됐을 때, 모델별 시간은 이랬다. 탐지 67.0ms, 차선 65.0ms, 깊이 192.4ms. 깊이가 압도적으로 무거웠다.

The depth model alone took almost as long as the other two combined. And it was doing a job we only used for one thing: turning a box into a number of meters.

> 깊이 모델 하나가 나머지 둘을 합친 것만큼 걸렸다. 그리고 그 모델은 우리가 딱 한 가지 용도로만 쓰는 일을 하고 있었다. 박스 하나를 미터 숫자 하나로 바꾸는 일.

## Our distances weren’t even in meters

There was a quieter problem too. The first version of Depth Anything we used gives relative depth: a value from 0 to 1, normalized for each frame. So our early rules said things like “0 to 0.2 means STOP.” But 0.2 in one frame and 0.2 in the next aren’t the same distance. It depends on what else is in the picture. Our slides talked about 10 m and 20 m. The model never told us meters at all.

> 더 조용한 문제도 있었다. 처음 쓴 Depth Anything은 상대 깊이를 준다. 프레임마다 0~1로 정규화된 값이다. 그래서 초기 규칙은 “0~0.2면 STOP” 같은 식이었다. 그런데 한 프레임의 0.2와 다음 프레임의 0.2는 같은 거리가 아니다. 화면에 뭐가 같이 찍혔는지에 따라 달라진다. 발표 자료는 10m, 20m를 말했지만, 모델은 처음부터 미터를 알려 준 적이 없었다.

We later moved to a version that outputs meters. But even as a TensorRT engine, depth still cost about 190 ms per run.

> 나중에 미터 단위를 내는 버전으로 바꿨다. 하지만 TensorRT 엔진으로 바꾼 뒤에도 깊이 모델은 한 번에 약 190ms가 들었다.

## “Maybe just drop the depth module”

At our third mentoring session, on February 23, we asked the question we’d been stuck on: the goal is 30 FPS, we’re at about 5, what else can we do?

> 2월 23일 세 번째 멘토링에서 계속 막혀 있던 질문을 했다. 목표는 30 FPS인데 지금 약 5 FPS다. 더 할 수 있는 게 뭘까?

The answer surprised me. Real self-driving systems, he said, don’t guess distance from a single image with a neural network. They calibrate a fixed camera and compute distance with geometry. It’s called IPM, inverse perspective mapping. And then: dropping the depth module entirely is a valid option.

> 답이 의외였다. 실제 자율주행 시스템은 이미지 한 장에서 신경망으로 거리를 추측하지 않는다고 했다. 고정된 카메라를 보정해 두고 기하학으로 거리를 계산한다. 그걸 IPM(역원근 변환)이라고 부른다. 그리고 덧붙였다. 깊이 모듈을 아예 빼는 것도 방법이다.

## One line of geometry

The idea fits in one picture. Our camera sits at a known height above a flat road. Anything standing on the road touches it at the bottom of its box. The lower that point is in the image, the steeper the camera has to look down to see it, and the closer it is.

<figure class="diagram">
<img src="/assets/img/posts/throwing-away-the-depth-model/ipm-side-view.svg" alt="Side view: camera height and the angle down to the bottom of a box give the distance">
<figcaption><strong>The whole idea, from the side.</strong> Know the height and the angle, and the distance follows.</figcaption>
</figure>

> 아이디어는 그림 한 장에 들어간다. 카메라는 평평한 도로 위 정해진 높이에 있다. 도로 위에 서 있는 물체는 박스 아래쪽에서 도로에 닿는다. 그 점이 이미지에서 아래에 있을수록 카메라가 더 가파르게 내려다봐야 하고, 그만큼 가깝다.

So the whole “depth model” becomes: distance = camera height ÷ tan(angle down to the bottom of the box). One division, one tangent. My teammate added this to our Python logic, and I carried it into the C++ node from Part 6.

> 그래서 “깊이 모델” 전체가 이렇게 된다. 거리 = 카메라 높이 ÷ tan(박스 아래쪽까지 내려다보는 각도). 나눗셈 하나, 탄젠트 하나. 팀원이 이걸 파이썬 로직에 넣었고, 나는 그걸 6편의 C++ 노드로 옮겼다.

<details class="note">
<summary>In plain words: where does the angle come from?</summary>
<p>From where the box sits in the image. Say the frame is 1,080 pixels tall and the camera sees 60° from top to bottom. Then the middle row of the image is “straight ahead,” and each pixel below it is a small step further down. For these numbers, that works out to about 935 pixels per unit of tan(angle).</p>
<p>A car whose box ends 160 pixels below the middle: angle ≈ 9.7°, distance = 1.2 ÷ tan 9.7° ≈ <strong>7.0 m</strong> → DRIVE.<br>A car whose box ends 260 pixels below the middle: angle ≈ 15.5°, distance ≈ <strong>4.3 m</strong> → STOP (limit 5.63 m).</p>
<p>Why the bottom of the box and not the middle? Because the bottom is where the car touches the road, and the formula only works for points on the road. Our mentor confirmed this one too.</p>
<p class="note-ko">이미지에서 박스가 놓인 위치에서 나온다. 프레임 높이가 1,080픽셀이고 카메라가 위아래로 60°를 본다고 하자. 그러면 이미지 가운데 줄이 “정면”이고, 그 아래 픽셀 하나하나가 조금씩 더 아래를 보는 셈이다. 이 숫자들로 계산하면 tan(각도) 1당 약 935픽셀이 된다.</p>
<p class="note-ko">박스 아래쪽이 가운데보다 160픽셀 아래인 차: 각도 약 9.7°, 거리 = 1.2 ÷ tan 9.7° ≈ 7.0m → DRIVE. 260픽셀 아래인 차: 각도 약 15.5°, 거리 약 4.3m → STOP(기준 5.63m).</p>
<p class="note-ko">왜 박스 가운데가 아니라 아래쪽일까? 아래쪽이 차가 도로에 닿는 점이고, 이 공식은 도로 위의 점에서만 맞기 때문이다. 이것도 멘토님께 확인받았다.</p>
</details>

## What it cost, and what it bought

Removing the depth model took the pipeline from 4.75 to 6.31 FPS on average. And the minimum and maximum got tighter too, 6.16 to 6.81. One less heavy model meant one less source of spikes.

> 깊이 모델을 빼자 파이프라인이 평균 4.75에서 6.31 FPS가 됐다. 최저와 최고 사이도 6.16~6.81로 좁아졌다. 무거운 모델 하나가 빠지니, 튀는 원인도 하나 줄었다.

It also gave us actual meters. The final rules say STOP within 5.63 m and SLOW within 6.5 m, and those numbers finally mean what they say. (Our slides still said 10 m and 20 m, from the early plan. The code is what actually ran.)

> 진짜 미터도 생겼다. 최종 규칙은 5.63m 안이면 STOP, 6.5m 안이면 SLOW이고, 이 숫자들은 마침내 적힌 그대로의 뜻을 갖는다. (발표 자료에는 초기 계획의 10m, 20m가 그대로 남아 있었다. 실제로 돈 건 코드다.)

But it isn’t free, and I want to be honest about what we assumed:

- **A flat road.** On a hill, the formula is simply wrong.
- **A known camera.** We used a camera height of 1.20 m, a 60° vertical field of view, and zero tilt. But our input was recorded driving video, not our own calibrated camera. So those numbers were reasonable assumptions, not measurements. A real system would calibrate the camera properly, with a checkerboard for lens distortion.
- **Boxes that end where the object touches the road.** A box cut off at the edge of the frame gives a wrong distance.

> 하지만 공짜는 아니다. 우리가 무엇을 가정했는지 솔직하게 적어 둔다.
>
> - 평평한 도로. 언덕에서는 공식이 그냥 틀린다.
> - 알려진 카메라. 카메라 높이 1.20m, 수직 시야각 60°, 기울기 0을 썼다. 그런데 우리 입력은 직접 보정한 카메라가 아니라 녹화된 주행 영상이었다. 그러니 이 숫자들은 측정값이 아니라 합리적인 가정이었다. 실제 시스템이라면 체크보드로 렌즈 왜곡까지 제대로 보정해야 한다.
> - 물체가 도로에 닿는 곳에서 끝나는 박스. 화면 가장자리에서 잘린 박스는 틀린 거리를 준다.

For a demo on a stand, those were fair trades. For a real car, the calibration would be the first thing to do.

> 받침대 위 시연에는 괜찮은 거래였다. 실제 차라면 보정이 가장 먼저 할 일이다.

## The whole project, in one chart

That’s the last of the four speedups. Here’s the whole journey:

<figure class="diagram">
<img src="/assets/img/posts/throwing-away-the-depth-model/fps-journey.svg" alt="Average FPS on the Xavier: 2.41, 4.75, 6.31, 8.55, against a 30 FPS goal">
<figcaption><strong>Average FPS on the Jetson Xavier NX, step by step.</strong> About 3.5 times faster, and still far from 30.</figcaption>
</figure>

> 네 번의 속도 향상 중 마지막이다. 전체 여정은 이렇다. 약 3.5배 빨라졌고, 여전히 30과는 멀다.

Looking at it now, what strikes me is where the speed came from. None of the four steps made a model better at its job. They were all about how and where things ran: compiling for the device, not shipping data around, not running a model we didn’t need.

> 지금 다시 보면 눈에 띄는 건 속도가 어디서 왔는지다. 네 단계 중 모델 자체를 더 잘하게 만든 건 하나도 없었다. 전부 어떻게, 어디서 돌리느냐의 문제였다. 기기에 맞게 컴파일하기, 데이터 이리저리 안 옮기기, 필요 없는 모델 안 돌리기.

## Looking back: the whole project

**What worked**

- **We measured everything.** Mean, min and max, per model, at every step. That’s the only reason I can write this series with real numbers instead of feelings.
- **We changed the goal when the facts changed.** The early pivot from “smart” to “fast on a small board” (Part 1) gave the project a question we could actually answer.
- **We were willing to delete things.** A teammate’s 14-hour lane model (Part 4). A clean multi-node design (Part 5). A whole depth network (this post). Every one of those deletions made the system better.

> 잘된 것
>
> - 전부 쟀다. 단계마다, 모델마다 평균, 최저, 최고. 이 시리즈를 느낌이 아니라 진짜 숫자로 쓸 수 있는 유일한 이유다.
> - 사실이 바뀌면 목표를 바꿨다. 초반에 “똑똑한 차”에서 “작은 보드에서 빠른 차”로 방향을 튼 덕분에(1편), 프로젝트가 실제로 답할 수 있는 질문을 갖게 됐다.
> - 지울 줄 알았다. 14시간 학습한 차선 모델(4편), 깔끔한 다중 노드 설계(5편), 깊이 신경망 하나 통째로(이번 편). 지운 것마다 시스템이 나아졌다.

**What didn’t**

- **30 FPS.** We got to 8.55. Honest result, still far from the goal.
- **The service side.** The judges said our technical score was high, but we never really answered who would use this and why. That’s why we didn’t win anything, and fair enough.
- **Slides and code drifted apart.** Distance thresholds, motor power, servo timings: the slides showed earlier plans, the code had the tuned values. Next time, the numbers on the slide come straight from the code.
- **Shortcuts that never got fixed.** The blocking servo and the hard-wired safety flag from Part 6. Fine for a demo, not fine for a car.

> 안 된 것
>
> - 30 FPS. 8.55까지 왔다. 정직한 결과지만, 목표와는 여전히 멀다.
> - 서비스 측면. 심사 쪽에서 기술 점수는 높았지만, 누가 왜 이걸 쓰는지에는 끝내 제대로 답하지 못했다고 했다. 상을 못 받은 이유이고, 맞는 말이다.
> - 발표 자료와 코드가 따로 놀았다. 거리 기준, 모터 출력, 서보 시간. 자료에는 예전 계획이, 코드에는 튜닝된 값이 있었다. 다음엔 발표 자료의 숫자를 코드에서 바로 가져오겠다.
> - 고치지 못한 타협. 6편의 블로킹 서보와 고정된 안전 플래그. 시연엔 괜찮았지만, 차에는 안 괜찮다.

**What I’d do differently**

1. **Time every stage from day one,** not just each model. More than once in this series I had to write “I didn’t measure that part separately.”
2. **Calibrate the real camera and test on the real car,** not on recorded video. IPM, steering and safety rules all depend on it.
3. **Start from the hardware’s limits.** We picked models first and found out what the Jetson could afford later. The other way round would have saved a lot of rework.

> 다르게 할 것
>
> 1. 모델별 시간만이 아니라 모든 단계의 시간을 첫날부터 재기. 이 시리즈에서 “그 부분은 따로 재지 않았다”를 한 번 넘게 써야 했다.
> 2. 녹화 영상이 아니라 실제 카메라를 보정하고 실제 차로 테스트하기. IPM도, 조향도, 안전 규칙도 전부 거기에 달려 있다.
> 3. 하드웨어의 한계에서 시작하기. 우리는 모델을 먼저 고르고, Jetson이 감당할 수 있는 건 나중에 알았다. 순서를 반대로 했으면 다시 하는 일을 많이 줄였을 것이다.

## A personal note

I started this project late, on the “recovery and rehab” line of our first slide. I joined in week three, picked up the deployment work nobody had claimed yet, and wrote most of my code with an AI pair programmer.

> 나는 이 프로젝트를 늦게 시작했다. 첫 진행 발표 슬라이드의 “완쾌 및 재활” 줄에서. 3주 차에 합류해서 아직 아무도 맡지 않은 배포 일을 집어 들었고, 코드 대부분을 AI 페어 프로그래머와 함께 짰다.

For a long time, that last part made me feel like I didn’t really own this project. Writing this series changed that. I went back through every number, every commit and every bug, and I can now explain why the engine had to be built on the Jetson, why FP16 erased the lanes, why one node beat three, and why a tangent beat a neural network. The code had help. The understanding is mine.

> 오랫동안 그 마지막 부분 때문에 이 프로젝트가 진짜 내 것 같지 않았다. 이 시리즈를 쓰면서 그게 바뀌었다. 숫자 하나, 커밋 하나, 버그 하나를 전부 다시 따라갔고, 이제는 설명할 수 있다. 엔진은 왜 Jetson에서 만들어야 했는지, FP16은 왜 차선을 지웠는지, 노드 하나가 왜 셋을 이겼는지, 탄젠트 하나가 왜 신경망을 이겼는지. 코드는 도움을 받았다. 이해는 내 것이다.

## What’s next on this blog

That’s the end of ROS ROYCE. Next, I’ll write about what I’m building now: a UE5 simulator that generates labeled driving datasets automatically. After Part 2 of this series, you can probably guess why automatic labels sound good to me.

> ROS ROYCE는 여기까지다. 다음에는 지금 만들고 있는 걸 쓸 것이다. 라벨이 붙은 주행 데이터셋을 자동으로 만들어 내는 UE5 시뮬레이터. 이 시리즈 2편을 읽었다면, 자동 라벨이 왜 나한테 반가운지 짐작할 수 있을 것이다.

Thanks for reading all seven.

> 일곱 편 끝까지 읽어 줘서 고맙다.
