---
title: "ROS ROYCE Retrospective #1: A $10 RC Car, a Jetson, and a Pivot"
date: 2026-12-04 10:00:00 +0900
description: "Five of us, one month, a 10,000-won RC car and a Jetson Xavier NX. The big picture of what we planned, what we actually built, and the numbers."
tags: [retrospective, jetson, ros2, tensorrt]
series: ROS ROYCE Retrospective
series_part: 1
category: projects
---

## Why I am writing this

This is a retrospective of ROS ROYCE, the final project of my AI bootcamp. Five of us had one month to build a self-driving system that runs on an edge device. The car itself was a 10,000-won RC car from Coupang. That is less than ten dollars.

> 이 글은 AI 부트캠프 최종 프로젝트였던 ROS ROYCE의 회고다. 다섯 명이 한 달 동안 엣지 디바이스에서 돌아가는 자율주행 시스템을 만들었다. 차는 쿠팡에서 산 1만 원짜리 RC카였다. 10달러도 안 된다.

The bootcamp was the LikeLion AI+ Computer Vision course. Our team was called Technologia, and the project ran from January 28 to February 27, 2026. The name ROS ROYCE is exactly the joke you think it is: ROS 2 plus a certain luxury car brand.

> 부트캠프는 멋쟁이사자처럼 AI+ 컴퓨터 비전 과정이었다. 팀 이름은 테크놀로지아였고, 프로젝트는 2026년 1월 28일부터 2월 27일까지 진행됐다. ROS ROYCE라는 이름은 생각하는 그 농담이 맞다. ROS 2에 어떤 고급 자동차 브랜드를 붙였다.

I am writing this almost a year later. I wanted to look back at what we actually did, what broke, and what I would do differently. This first post is the big picture. The next ones go deeper into each problem.

> 거의 1년이 지나서 쓰는 글이다. 우리가 실제로 뭘 했는지, 뭐가 망가졌는지, 다시 하면 뭘 다르게 할지 돌아보고 싶었다. 이번 1편은 전체 그림이고, 다음 편부터 문제 하나씩 깊게 들어간다.

## I started late

When the project kicked off, I wasn’t really there. On our first progress slide, every teammate had a job next to their name. Mine said “recovery and rehab.”

> 프로젝트가 시작됐을 때 나는 사실상 없었다. 첫 진행 발표 슬라이드에는 팀원마다 이름 옆에 맡은 일이 적혀 있었는데, 내 이름 옆에는 “완쾌 및 재활”이라고 적혀 있었다.

So for roughly the first week, the team picked the datasets and trained the first models without me. I joined the logic team at the start of week two. By then the models were already moving. The deployment side was still open, so that became my part: TensorRT conversion and ROS 2 with a teammate, and later the C++ version of the whole node.

> 그래서 첫주는 팀원들이 나 없이 데이터셋을 고르고 첫 모델들을 학습시켰다. 나는 2주 차가 시작될 때 로직 팀으로 합류했다. 그때는 이미 모델 쪽이 굴러가고 있었고, 배포 쪽은 아직 비어 있었다. 그래서 그게 내 몫이 됐다. 팀원 한 명과 함께 TensorRT 변환과 ROS 2를 맡았고, 나중에는 노드 전체를 C++로 옮겼다.

One honest note: I wrote that C++ code with Claude as a pair programmer. I’m not going to pretend I typed every line from scratch. What I can tell you is why each part is the way it is, because I had to debug all of it on the board.

> 솔직하게 하나 밝혀 둔다. 그 C++ 코드는 Claude를 페어 프로그래머 삼아 짰다. 한 줄 한 줄 다 직접 쳤다고 할 생각은 없다. 대신 각 부분이 왜 그렇게 생겼는지는 말할 수 있다. 보드 위에서 전부 직접 디버깅해야 했으니까.

<details class="note">
<summary>In plain words: what are TensorRT and ROS 2?</summary>
<p><strong>TensorRT</strong> is NVIDIA’s tool that takes a trained model and rebuilds it for one specific GPU. It merges layers, picks the fastest way to run each one, and can use smaller numbers (FP16) to go faster. The result is an “engine” file. That engine only runs on the same kind of GPU and the same TensorRT version. Remember that, it comes back in Part 3.</p>
<p><strong>ROS 2</strong> is a framework robots use to split work into small programs called <em>nodes</em>. Nodes talk by sending messages on named channels called <em>topics</em>. One node publishes camera images, another subscribes and runs a model on them.</p>
<p class="note-ko">TensorRT는 학습이 끝난 모델을 특정 GPU 하나에 맞게 다시 짜 주는 NVIDIA 도구다. 레이어를 합치고, 각 레이어를 가장 빠르게 돌리는 방법을 고르고, 더 작은 숫자(FP16)를 써서 속도를 낸다. 결과물은 “엔진” 파일이다. 이 엔진은 같은 종류의 GPU, 같은 TensorRT 버전에서만 돈다. 이건 3편에서 다시 나온다.</p>
<p class="note-ko">ROS 2는 로봇의 일을 노드라는 작은 프로그램들로 나누는 프레임워크다. 노드끼리는 토픽이라는 이름 붙은 채널로 메시지를 주고받는다. 한 노드가 카메라 이미지를 보내면, 다른 노드가 받아서 모델을 돌린다.</p>
</details>

## The plan we started with

Our first plan was ambitious. Real roads are full of occlusion: a truck in front hides the lane lines, the stop line, the whole drivable area. So the team wanted to recover the hidden road using information from past frames. On top of that, we wanted to track pedestrians on the sidewalk and warn early when one was about to step into the road, with four levels from SAFE to EMERGENCY.

> 처음 계획은 거창했다. 실제 도로는 가림(occlusion) 투성이다. 앞에 트럭이 있으면 차선도, 정지선도, 주행 가능 영역 전체도 가려진다. 그래서 팀은 이전 프레임 정보로 가려진 도로를 복원하려고 했다. 거기에 인도 위 보행자를 추적해서, 차도로 들어오려는 순간을 SAFE부터 EMERGENCY까지 네 단계로 미리 경고하려고 했다.

The challenge list went further: right turns that check the pedestrian signal, left turns at intersections, predicting where a hidden pedestrian reappears, and maybe moving everything into the CARLA simulator.

> 도전 과제 목록은 더 길었다. 보행자 신호를 보고 하는 우회전, 교차로 좌회전, 가려졌던 보행자가 다시 나타날 위치 예측, 여유가 되면 CARLA 시뮬레이터로 옮기기까지.

Each of these is a research topic on its own. We had about a month, a dataset that did not even have the labels we needed, and hardware we didn’t even have yet. Something had to give.

> 하나하나가 그 자체로 연구 주제다. 우리한테는 한 달 남짓, 필요한 라벨조차 없는 데이터셋, 아직 손에 들어오지도 않은 하드웨어가 있었다. 뭔가는 내려놓아야 했다.

## The pivot

The turning point was our first mentoring session on February 3. Our mentor was a vision AI engineer with five years in the field, and he didn’t sugarcoat it. Our project, as planned, was mostly 2D detection, and it wasn’t that hard.

> 전환점은 2월 3일 첫 멘토링이었다. 멘토님은 5년 차 비전 AI 엔지니어였고, 돌려 말하지 않았다. 우리 계획은 대부분 2D 디텍션이었고, 그렇게 어려운 프로젝트가 아니라고 했다.

What he said instead stuck with me:

- Onboard autonomy, where the car decides for itself, is worth more in a portfolio than a cloud setup.
- In the industry, this kind of code runs in C++. ROS 2 and C++ are basic tools for a vision engineer.
- Perception has to finish in about 20 to 30 ms. On a Jetson, that means making models lighter is the real job.

> 대신 해 준 말이 오래 남았다.
>
> - 차가 스스로 판단하는 온보드 자율주행이 클라우드 구조보다 포트폴리오 가치가 크다.
> - 현업에서는 이런 코드가 C++로 돈다. ROS 2와 C++은 비전 엔지니어의 기본기다.
> - 인지는 20~30ms 안에 끝나야 한다. 젯슨에서는 결국 모델을 가볍게 만드는 게 진짜 일이다.

So the question changed. It stopped being “how smart can the car be?” and became “how fast can this run on a small board?” By our third midterm on February 20, we made it official. Fewer scenarios, no turns. The goal was now low latency, a real port to an embedded board, and hands-on ROS 2 and C++.

> 그래서 질문이 바뀌었다. “차가 얼마나 똑똑할 수 있나?”에서 “이게 작은 보드에서 얼마나 빨리 돌 수 있나?”로. 2월 20일 세 번째 중간발표에서 공식적으로 목표를 바꿨다. 시나리오는 줄이고 회전은 뺐다. 새 목표는 낮은 지연, 실제 임베디드 보드 포팅, 그리고 ROS 2와 C++을 직접 다뤄 보는 것이었다.

## What we actually built

The hardware was simple. A cheap RC car from Coupang gave us the DC motors and the wheels. A steering servo turned the front wheels. An NVIDIA Jetson Xavier NX, borrowed from the bootcamp, did all the thinking and drove the motors through a motor driver.

> 하드웨어는 단순했다. 쿠팡에서 산 싼 RC카에서 DC 모터와 바퀴를 가져왔다. 조향 서보가 앞바퀴를 돌렸다. 부트캠프에서 빌린 NVIDIA Jetson Xavier NX가 모든 판단을 하고, 모터 드라이버를 거쳐 모터를 돌렸다.

One thing to be clear about: the car never drove on a real road. There was no camera on it. We played recorded Korean driving videos into the system, and the car sat on a stand in front of a monitor. When the video showed a car stopping ahead, our wheels stopped. When the road curved, our front wheels turned.

> 하나는 분명히 해 둔다. 이 차는 실제 도로를 달린 적이 없다. 카메라도 달려 있지 않았다. 녹화된 한국 도로 주행 영상을 시스템에 넣었고, 차는 모니터 앞 받침대 위에 올려져 있었다. 영상 속 앞차가 서면 우리 바퀴가 멈췄고, 도로가 휘면 앞바퀴가 꺾였다.

For every frame, three things happen:

1. **Detection.** One YOLO26 model finds 12 classes: traffic lights by color, cars, pedestrians, stop lines, and crosswalks.
2. **Lane segmentation.** A DeepLabV3+ model draws the current lane. That lane becomes our danger zone and gives us the steering angle.
3. **Distance.** At first, a Depth Anything V2 model guessed how far each object was. Later we threw it away and used geometry instead. More on that in Part 7.

> 프레임마다 세 가지가 일어난다.
>
> 1. 디텍션: YOLO26 모델 하나가 12개 클래스를 찾는다. 색깔별 신호등, 차, 보행자, 정지선, 횡단보도.
> 2. 차선 세그멘테이션: DeepLabV3+ 모델이 지금 달리는 차선을 그린다. 그 차선이 위험 구역이 되고, 조향각도 여기서 나온다.
> 3. 거리: 처음에는 Depth Anything V2 모델이 물체까지 거리를 추정했다. 나중에 이 모델을 버리고 기하학으로 바꿨다. 자세한 건 7편에서.

<details class="note">
<summary>In plain words: boxes vs. pixels, and distance from one photo</summary>
<p><strong>Detection</strong> draws a box: “there is a car here.” <strong>Segmentation</strong> colors every pixel: “these pixels are our lane.” YOLO is a detection model. DeepLabV3+ is a segmentation model.</p>
<p><strong>Distance without a depth model.</strong> Our camera sat about 1.2 m above a flat road. On a flat road, the lower an object touches the ground in the image, the closer it is. So we only need the angle from the camera down to the bottom of the box: distance = camera height ÷ tan(angle).</p>
<p>Looking 13° down: 1.2 ÷ tan 13° ≈ <strong>5.2 m</strong> → STOP (limit 5.63 m).<br>Looking 11° down: ≈ <strong>6.2 m</strong> → SLOW (limit 6.5 m).<br>Looking 9° down: ≈ <strong>7.6 m</strong> → DRIVE.</p>
<p>This trick has a name: IPM, inverse perspective mapping. It breaks on hills, but our test roads were flat.</p>
<p class="note-ko">디텍션은 박스를 친다. “여기 차가 있다.” 세그멘테이션은 픽셀마다 색을 칠한다. “이 픽셀들이 우리 차선이다.” YOLO는 디텍션 모델이고, DeepLabV3+는 세그멘테이션 모델이다.</p>
<p class="note-ko">Depth 모델 없이 거리 재기. 카메라는 평평한 도로 위 약 1.2m 높이에 있었다. 평평한 도로에서는 물체가 화면 아래쪽에서 땅에 닿을수록 가깝다. 그래서 카메라에서 박스 아래쪽까지 내려다보는 각도만 알면 된다. 거리 = 카메라 높이 ÷ tan(각도).</p>
<p class="note-ko">13° 아래를 보면 약 5.2m → STOP(기준 5.63m). 11°면 약 6.2m → SLOW(기준 6.5m). 9°면 약 7.6m → DRIVE.</p>
<p class="note-ko">이 방법의 이름이 IPM(역원근 변환)이다. 언덕에서는 틀리지만, 우리 테스트 도로는 평평했다.</p>
</details>

Then a simple rule-based logic picks one of three states. STOP when a car or pedestrian in our lane gets too close, or when the light is red or yellow and the stop line is near. SLOW when they are a bit farther, or when the light is red or yellow but the stop line is still far. DRIVE for everything else. STOP cuts the motor, SLOW lowers the power, and DRIVE runs at cruising speed.

> 그다음 단순한 규칙 기반 로직이 세 가지 상태 중 하나를 고른다. 내 차선 안의 차나 보행자가 너무 가까우면, 또는 빨간불이나 노란불인데 정지선이 가까우면 STOP. 조금 더 멀거나, 빨간불이나 노란불인데 정지선이 아직 멀면 SLOW. 나머지는 DRIVE. STOP은 모터를 끊고, SLOW는 출력을 낮추고, DRIVE는 평소 속도로 달린다.

<details class="note">
<summary>In plain words: how do you “lower the power”? (PWM)</summary>
<p>The Jetson can’t output “half a volt.” It can only switch a pin on and off. So it switches very fast, 1,000 times a second, and the share of time it stays on sets the power. That share is called the <strong>duty cycle</strong>.</p>
<p>In our code: STOP turns it off, SLOW is 40% on, DRIVE is 60% on.</p>
<p class="note-ko">젯슨은 “전압 절반”을 낼 수 없다. 핀을 켜고 끄는 것만 할 수 있다. 그래서 1초에 1,000번씩 아주 빠르게 켰다 껐다 하고, 켜져 있는 시간의 비율로 힘을 조절한다. 이 비율을 듀티 사이클이라고 부른다.</p>
<p class="note-ko">우리 코드에서는 STOP이 끄기, SLOW가 40%, DRIVE가 60%였다.</p>
</details>

Steering had its own surprise. Our servo was a continuous-rotation type. You can’t tell it “go to 5 degrees.” You can only tell it “spin left” and decide when to stop. So we steered with time, not angles. And it spun faster to the right than to the left. Turn left for 0.3 seconds, turn right for 0.3 seconds, and the wheels did not come back to center. We ended up tuning eight separate timing values, one for each direction and step.

> 조향에는 따로 반전이 있었다. 우리 서보는 연속 회전형이었다. “5도로 가”라고 말할 수 없고, “왼쪽으로 돌아”라고 한 뒤 언제 멈출지만 정할 수 있다. 그래서 각도가 아니라 시간으로 조향했다. 그런데 오른쪽으로 도는 속도가 왼쪽보다 빨랐다. 왼쪽으로 0.3초, 오른쪽으로 0.3초 돌리면 바퀴가 가운데로 돌아오지 않았다. 결국 방향과 단계마다 하나씩, 시간 값 여덟 개를 따로 맞췄다.

{% include diagrams/ros-royce-pipeline.html %}

That’s the whole loop, as it ended up. Every frame splits into two paths. The lane path turns the front wheels. The object path decides how fast we go, or whether we go at all. And the lane edges tell the object path which objects are actually in our way.

> 이게 최종적으로 완성된 루프 전체다. 프레임 하나가 두 갈래로 나뉜다. 차선 쪽은 앞바퀴를 꺾는다. 객체 쪽은 얼마나 빨리 갈지, 아니면 아예 설지를 정한다. 그리고 차선 경계가 객체 쪽에 어떤 물체가 진짜 우리 앞을 막고 있는지 알려준다.

## The numbers

We aimed for 30 FPS on the Xavier. We got about 8.5.

```text
Expected: 30 FPS (real-time)
Got:      8.55 FPS on average, 10.5 at best
```

> 목표는 Xavier에서 30 FPS였다. 결과는 약 8.5였다.

That sounds bad, and it is far from the goal. But here is where we started. The same pipeline, run as plain PyTorch on the Xavier, gave 2.41 FPS. Every step after that came from one specific change:

> 나쁘게 들리고, 실제로 목표와 거리가 멀다. 그런데 출발점을 보면 다르다. 같은 파이프라인을 Xavier에서 PyTorch 그대로 돌리면 2.41 FPS였다. 그 뒤로 올라간 모든 단계는 구체적인 변경 하나씩에서 나왔다.

| Step | What changed | Mean FPS | Min to max FPS |
| --- | --- | --- | --- |
| 1 | PyTorch models as they were | 2.41 | 2.19 to 5.60 |
| 2 | Models converted to TensorRT | 4.75 | 4.33 to 7.16 |
| 3 | Depth model replaced with geometry (IPM) | 6.31 | 6.16 to 6.81 |
| 4 | Whole loop rewritten as one ROS 2 node in C++ | 8.55 | 8.14 to 10.5 |

> 표: 1단계 PyTorch 그대로 2.41 / 2단계 TensorRT 변환 4.75 / 3단계 Depth 모델을 기하학(IPM)으로 교체 6.31 / 4단계 전체 루프를 C++ ROS 2 노드 하나로 재작성 8.55. 마지막 열은 최소~최대 FPS.

That is about 3.5 times faster than where we began. I put the min and max next to the mean on purpose. One of our mentors told us that in autonomous driving, people look at the worst case and the spread, not just the average. A system that is fast on average but spikes now and then is not a system you can trust. You can see that in step 1: it sometimes hit 5.6 FPS, but most frames crawled at around 2.

> 처음보다 약 3.5배 빨라졌다. 평균 옆에 최소·최대를 일부러 넣었다. 멘토님이 자율주행에서는 평균만이 아니라 최악의 경우와 흔들림을 본다고 했다. 평균은 빠른데 가끔 튀는 시스템은 믿을 수 없다. 1단계에서 그게 보인다. 가끔 5.6 FPS까지 나왔지만 대부분의 프레임은 2 정도로 기어갔다.

We didn’t win an award. Two teams were picked, and we weren’t one of them. The feedback we heard from the people running the program was that our technical score was high, but the service side was weak. Who uses this, and why? We never really answered that. Fair enough.

> 상은 못 받았다. 두 팀이 뽑혔고, 우리는 아니었다. 운영하시는 분들께 들은 피드백은 기술 점수는 높았지만 서비스 측면이 약했다는 것이었다. 이걸 누가, 왜 쓰는가? 우리는 그 질문에 제대로 답하지 못했다. 맞는 말이다.

## What I took away

Three things from this project I still think about:

- **Measure before you fix.** Splitting the models into separate ROS 2 nodes looked like the right design. It made segmentation 60 times slower. Only the timing logs showed it.
- **The simple tool can win.** Replacing a whole depth network with one line of geometry took us from 4.75 to 6.31 FPS.
- **On an edge device, the setup is part of the model.** The same model needs a different engine on a different machine, built with the TensorRT version that machine actually has.

> 이 프로젝트에서 아직도 생각나는 세 가지.
>
> - 고치기 전에 재라. 모델을 ROS 2 노드별로 나누는 게 맞는 설계처럼 보였다. 그런데 세그멘테이션이 60배 느려졌다. 시간 로그를 찍고 나서야 보였다.
> - 단순한 도구가 이길 때가 있다. Depth 신경망 하나를 기하학 한 줄로 바꿨더니 4.75에서 6.31 FPS가 됐다.
> - 엣지 디바이스에서는 환경도 모델의 일부다. 같은 모델이라도 기계가 다르면 엔진을 다시 만들어야 하고, 그 기계에 실제로 깔린 TensorRT 버전으로 만들어야 한다.

## What’s next

This post was the map. The rest of the series goes into the parts where I actually got stuck. One problem per post.

> 이번 글은 지도였다. 나머지 시리즈는 내가 실제로 막혔던 부분들로 들어간다. 한 편에 문제 하나씩.

- **Part 2 · One Detector, Three Datasets.** How we merged cars, pedestrians, traffic lights, stop lines and crosswalks into one 12-class YOLO model, using other models to label the data for us.
- **Part 3 · Same Model, Different Machine.** Why an engine built on Colab is useless on a Jetson, and what “version match” really means on an edge device.
- **Part 4 · FP16 Erased My Lanes.** The lane model ran faster in half precision, and stopped seeing lanes. Why that happened, and why a smaller backbone fixed it.
- **Part 5 · ROS 2 Made It 60x Slower.** We split the models into separate nodes, the right way by the book. Segmentation went from 50 ms to 3000 ms.
- **Part 6 · From Python to C++ on a Jetson.** One node, one loop, GPIO through sysfs. What I built, and the parts I would still fix.
- **Part 7 · Throwing Away the Depth Model.** One line of geometry replaced a neural network. Plus the full retrospective.

> - 2편 · 탐지기 하나, 데이터셋 셋: 차·보행자·신호등·정지선·횡단보도를 12클래스 YOLO 모델 하나로 합친 방법. 다른 모델에게 라벨링을 맡겼다.
> - 3편 · 같은 모델, 다른 기계: Colab에서 만든 엔진이 Jetson에서 쓸모없는 이유, 그리고 엣지 디바이스에서 “버전을 맞춘다”는 게 진짜 무슨 뜻인지.
> - 4편 · FP16이 차선을 지웠다: 차선 모델이 반정밀도에서 더 빨라졌고, 차선을 못 보게 됐다. 왜 그랬는지, 왜 더 작은 백본이 해결했는지.
> - 5편 · ROS 2가 60배 느려졌다: 교과서대로 모델을 노드별로 나눴다. 세그멘테이션이 50ms에서 3000ms가 됐다.
> - 6편 · Jetson 위에서 Python에서 C++로: 노드 하나, 루프 하나, sysfs로 GPIO. 내가 만든 것, 그리고 아직 고치고 싶은 부분.
> - 7편 · Depth 모델을 버리다: 기하학 한 줄이 신경망 하나를 대신했다. 그리고 전체 회고.

The short version of this whole project: we didn’t make it fast enough. But we found out where the time actually goes. That part I can explain line by line. So that’s what the next six posts are.

> 이 프로젝트를 짧게 말하면: 충분히 빠르게 만들지 못했다. 하지만 시간이 실제로 어디서 새는지는 알아냈다. 그건 한 줄 한 줄 설명할 수 있다. 그래서 다음 여섯 편은 그 이야기다.
