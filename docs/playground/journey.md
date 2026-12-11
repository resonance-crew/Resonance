# Playground：先回答一題，再看別人的故事（user journey）

2026-12-11 · branch `playground` · 依據 [11/26 討論記錄](meeting-2026-11-26.md)

這份是 playground 第一個實驗的使用者旅程、題目草稿和資料設計。UI 設計和實作都照這份走，改動先改這裡。

## 0. 這個實驗要驗證什麼

方方的提案：大家回答同一個問題，選了相同或不同選項的人就有了交集，再從這個交集去讀彼此的故事。這輪要用自己人和朋友試出三件事：

1. 一個點一下就能回答的問題，能不能讓「不知道要寫什麼」的人開始讀、開始寫。
2. 看到「多少人跟我一樣」和「另一邊的人怎麼想」，會不會比現在的 feed 更容易找到共振。
3. 題目會不會讓人覺得在被收集資料，或讓共振變成別的東西（念誠的擔心）。

11/26 定下來的四件事，這輪照做，不重開：

- 自由寫故事照舊，問題是另一條路，首頁 feed 不動。
- 題目由人寫（這份的題目是草稿，等方方和念誠改），不讓 AI 生成，畫面上也沒有任何 AI 寫的字。
- 每一題都能跳過，跳過和回答一樣大、一樣好按。
- 目的是引出故事。我們只存回答本身，不做問卷、不寫使用者畫像、不把回答送進正式版的推薦。

## 1. 在哪裡、給誰看

- 網址 `https://playground.resonance.channel`，是 branch `playground` 的 Vercel preview，資料是正式版的 Firestore（讀得到真的卡片）。
- 整個功能看 `NEXT_PUBLIC_PLAYGROUND === '1'`。沒設這個變數的部署（正式版、其他 preview、本機）頁面是 404，API 也是 404，首頁不出現任何入口。
- playground 上每一頁的 header 有一個小小的「測試版」記號（en `Playground`），點了到 `/questions`，那頁開頭一句說明這是給朋友試的新功能。
- 不讓搜尋引擎收錄：每個回應帶 `X-Robots-Tag: noindex, nofollow`，每頁帶 `<meta name="robots" content="noindex, nofollow">`，`robots.txt` 在 preview 本來就全部 disallow（`src/app/robots.ts` 看 `VERCEL_ENV`）。
- 只做網頁，這輪不動 iOS、Android，也不動 `/api/v1`。

## 2. 四種人

| 誰 | 他現在的狀況 | 他在這個實驗裡會怎麼走 | 我們想知道 |
| --- | --- | --- | --- |
| **新註冊的人** | 剛取好筆名，對共振還沒有感覺，首頁是一堆陌生人的長文 | 註冊完先看到一題（可跳過），答完直接看到跟他一樣的人寫的故事 | 一進來就問一題，是幫他找到入口，還是多一道門檻 |
| **不知道要寫什麼的人** | 有帳號、讀過幾篇，想寫但覺得自己沒有「生命故事」 | 從首頁的題目點進去，看到同一選項的人寫了什麼，從選項的引子開始寫 | 一個具體的問題加上別人的故事，能不能讓他寫出第一張卡 |
| **已經在寫的人** | 寫過幾張卡（像 Neo），想要有人讀、有共鳴 | 回答後打開「把我的故事也放在這裡」，他舊的公開卡就出現在同選項底下，也可能從題目再寫一張 | 題目能不能幫他的卡找到「處境相近」的讀者 |
| **只想看看的人** | 沒登入，從朋友傳的連結進來，不打算註冊 | 不登入也能點選項、看比例、讀故事，回答只留在這台裝置 | 沒有帳號的人，看完會不會想多讀幾篇、甚至註冊 |

## 3. 入口

一個人會在四個地方遇到題目。每個入口都只出現**一題**，不會一次丟一整份問卷。

| 入口 | 在哪裡 | 出現的條件 | 點了之後 |
| --- | --- | --- | --- |
| **A. 首頁** | `/home` 最上面一條 band，feed 照常在下面 | 他還有沒回答的題目，而且今天還沒在首頁回答或跳過過。全部答完，30 天後會把最早答的那題再問一次（見 §7） | 選項直接在 band 裡點，點了就記下回答，進到 `/questions/{id}` 看結果 |
| **B. 註冊完** | 註冊流程的最後一步（取筆名）之後，原本去 `/home`，改去 `/questions/dream?from=signup` | 只有一次，而且註冊時沒有帶 `next`（從某一題的連結來註冊的人，回到那一題） | 頁首說「先問你一題」，跳過跟回答一樣大。答完或跳過都看到結果和故事，頁尾有「到首頁」 |
| **C. 分享的連結** | `/questions/{id}`，朋友用 LINE、IG 傳來 | 不用登入 | 同一頁，看得到題目和選項，比例和故事點了選項才出現 |
| **D. 卡片頁** | 從某一題寫出來、公開具名的卡，標題上方一行「回答「你現在有夢想嗎？」」 | 卡片跟題目有連結（§6） | 到那一題 |

另外 `/questions` 是全部題目的列表（像課程的目錄），從「測試版」記號進來。

## 4. 一步一步

以「不知道要寫什麼的人」從首頁進來為主線，其他人不同的地方寫在每一步裡。

### 第 1 步：看到一個問題

- **看到**：首頁最上面一條 band，一行題目「你現在有夢想嗎？」，下面四個選項加「先跳過，只想看看」，每個選項是一行字。沒有說明、沒有進度條、沒有「完成 6 題可以得到…」。
- **做**：還沒做任何事，可以直接往下滑去看 feed。
- **感覺**：這題跟我有關，而且不用想太久就答得出來。
- **拿掉的阻力**：不用打字、不用登入、不用離開首頁才能看到選項。題目夠具體，四個選項裡幾乎總有一個像自己。
- **我們知道了什麼**：還沒有。看到不算回答。

### 第 2 步：點一個選項，或跳過

- **看到**：點下去的那一行有被選到的樣子，馬上進到結果（同一個題目頁，不跳轉兩次）。
- **做**：點一下。就這樣。沒有「確定送出」。點錯了，在結果頁點另一個選項就改過來（10 分鐘內改的不算一次新的回答，直接覆蓋）。
- **感覺**：很快，沒有被審問。
- **拿掉的阻力**：一次點擊就完成，跳過也是一次點擊。跳過的人跟回答的人看到一樣多東西，跳過不會被懲罰。
- **我們知道了什麼**：這個人在這題選了哪一個，或選擇跳過。已登入的存在伺服器（`playgroundAnswers`），沒登入的只存在這台裝置的 `localStorage`。

### 第 3 步：看到有多少人跟你一樣

- **看到**：選項還在原地，每一行旁邊多了一條手畫的比例線和百分比，自己選的那行標出來。「先跳過，只想看看」那一行的尾巴寫「12 人」，是跳過的人數（只寫在這裡，下面不再寫一次）。
  - 回答（不含跳過）的人還不到 10 位時，不顯示任何比例，只寫「目前 7 人回答，滿 10 人後會顯示比例」。
  - 某個選項不到 3 人，那一行寫「少數」，不寫數字。其他選項的比例只算「不是少數」的那些回答，加起來是 100，所以不會剩下一個數字讓人用 100 減出少數是幾 %（流程測試：8 / 2 / 0 / 0 原本顯示 80% · 少數 · 0% · 0%，少數就是 20%，兩個人）。
  - 沒登入的人自己的回答不算進比例，結果頁有一行「你的回答只留在這台裝置，登入後才會算進來」。
- **做**：看，或點其他選項那一行，跳到那個選項的故事。
- **感覺**：原來有這麼多人跟我一樣，或原來我是少數。兩種都可以，重點是知道自己大概在哪裡（念誠說的「數字能讓讀者很快知道自己在什麼位置」）。
- **拿掉的阻力**：比例放在選項旁邊，不用另外打開統計。點「其他選項」就能到另一邊看看（方方：「就算現在沒有夢想，也可以到有夢想的那一邊看看」）。
- **我們知道了什麼**：同上。這一步不多記任何東西。

### 第 4 步：讀他們的故事

- **看到**：比例下面是故事，分兩層，都用現有的卡片列（`CardLinkGrid` / `StoryCard` 那一套，標題、摘要、作者或匿名，**不顯示標籤、不顯示推薦原因**）：
  1. **跟你一樣的人**：選了同一個選項、而且打開了「把我的故事也放在這裡」的人，他們公開具名的卡，加上從這一題這個選項寫出來、公開具名的卡（§6）。新的在前，最多 6 張。
  2. **跟這個選項有關的故事**：用選項的錨句（§9）在現有的推薦向量裡找最接近的公開卡，匿名卡也可以出現（照 feed 的樣子，不顯示作者）。分數低於門檻的不放，最多 6 張。
  3. 再下面是**其他選項**，每個選項一行標題加 2 張故事，「看更多」打開那個選項。跳過的人一進來看到的就是這一層，每個選項都一樣多。
- **做**：點一張卡，進到原本的卡片頁，共振、小紙條、用卡片回應都照舊。
- **感覺**：「在別人的故事裡看到我」（方方）。另一邊的故事讓他跳出自己的想法。
- **拿掉的阻力**：不用自己搜尋，也不用在一整個 feed 裡猜哪篇跟自己有關，題目已經把範圍縮小了（「有了主題，就能在比較明確的範圍裡找到跟自己共振的故事」）。
- **我們知道了什麼**：不多記。點卡片之後的讀卡紀錄（`readerSignals`）照正式版原本的規則走，這輪不新增。

### 第 5 步：想寫的話，寫自己的

- **看到**：故事列表的最後（還有「跟你一樣的人」沒有故事時，放在那一層的位置）一個按鈕「寫下你的」，上面一行是這個選項的引子，例如「是哪件事讓你開始懷疑？」。
- **做**：點了到 `/write?question=dream&option=doubting`。沒登入的人先去登入，登入完回到寫作頁（middleware 原本就會帶回原路徑）。
  - 寫作頁標題上方一行小字：「從「你現在有夢想嗎？」寫起 · 最近開始懷疑原本的夢想」，右邊一個 ✕ 可以拿掉。故事的 placeholder 換成這個選項的引子。**題目和引子不寫進標題或故事**，卡片是他自己的。
  - 發表時，如果是公開且具名，發表步驟多一行「這張卡會出現在「最近開始懷疑原本的夢想」底下」，他可以在這裡取消。匿名或私人卡不放到選項底下，這一行改說「匿名和私人的卡不會放在選項底下」。
- **感覺**：有一個開頭，不是面對一張白紙。寫完會有讀者，因為同一題的人會看到。
- **拿掉的阻力**：從題目到寫作頁一次點擊，引子就是第一句話的方向。不想照題目寫，拿掉那一行就是一張普通的卡。
- **我們知道了什麼**：這張卡是從哪一題、哪個選項寫出來的（`playgroundCardLinks`）。

### 第 6 步：回來

- 首頁的 band 每天最多出一題，下一題是他還沒答過的（照 §9 的順序）。
- `/questions` 列出全部題目，答過的寫著「你上次選了…」和日期，可以重答。
- 已登入、至少答了一題的人，`/questions` 最上面多一排「給你的故事」（§8）。

## 5. 沒登入和已登入

| | 沒登入 | 已登入 |
| --- | --- | --- |
| 回答、跳過 | 可以，存在 `localStorage`（`resonance:playground:answers`） | 可以，存在 `playgroundAnswers` |
| 算進比例 | 不算 | 算，只算每個人在每題最新的那次 |
| 看比例和故事 | 可以，跟已登入一樣 | 可以 |
| 「把我的故事也放在這裡」 | 看不到這個開關 | 每一題各自一個開關，預設關 |
| 寫 | 點了先去登入 | 直接到寫作頁 |
| 給你的故事 | 沒有 | 有（§8） |

**登入時把裝置上的回答併進帳號**：登入或註冊成功後，自動把這台裝置上 30 天內的回答送到 `POST /api/playground/answers/claim`。伺服器上那題已經有回答的，以伺服器的為準，裝置上的那筆丟掉。併完清掉 `localStorage`，結果頁出現一次「你登入前的 2 個回答已經算進來了」。理由：這輪最大的問題是人太少，朋友多半先從連結點進來、之後才註冊，他們的回答不該白點。回答本身只進比例，不會被別人看到，所以自動併進來不會讓人意外。

## 6. 誰的故事會出現在選項底下

一個具名的人出現在「跟你一樣的人」底下，等於告訴別人他選了這個選項。所以這一層只放他自己同意的：

- 他在那一題打開了「把我的故事也放在這裡」（結果頁、自己選的選項下面一行，預設關）。打開後，他**公開、具名、已發表、沒在垃圾桶、列得出來**（不是 `thin`、不是 `unlistedCard`、不是 `unlistedForStrangers`）的卡出現在那個選項底下。他改答別的選項，卡就跟著移過去。關掉就消失。
- 或是他從這一題這個選項寫出來、公開具名發表的卡，而且發表時沒取消那一行（§4 第 5 步）。之後他在卡片的 ⋯ 選單可以「從這一題拿掉」。

不管哪一種，都**只放具名的公開卡，永遠不放匿名卡和私人卡**，讀的時候每次重新檢查卡片現在的狀態。封鎖照正式版：讀者和作者之間任何一方封鎖了對方，這張具名卡就不出現（`.claude/rules/safety.md`）。第二層「跟這個選項有關的故事」是用向量找的，跟誰選了什麼無關，所以匿名的公開卡可以出現，照 feed 的規則不顯示作者，也不因任何人的封鎖消失。一張卡在同一題的頁面上只出現一次：同時接近好幾個選項的卡，只放在它最接近的那個選項底下；已經在某個選項「跟你一樣的人」出現的卡，也不會再出現在其他層（UI 審查：同一張卡曾是四個選項唯一的預覽）。

自己的卡不出現在自己看的列表裡。

## 7. 重答

題目像課程的作業，可以隔一段時間再答一次，看自己有沒有變。

- 每一題隨時可以重答（`/questions/{id}` 點另一個選項）。上一個回答移進 `history`，最多留 12 筆。
- 結果頁自己選的那行下面寫「上次你選了「還沒找到，有點徬徨」· 3 週前」，只有他自己看得到。
- 全部題目都答過以後，首頁的 band 在某一題答滿 30 天時把它再問一次，題目上方一行「過了一陣子，還是這樣嗎？」。一天最多一題。
- 不做連續天數、不做徽章、不做完成率。`/questions` 只寫「第 2 題，共 6 題」。

## 8. 回答怎麼改變我們推薦的東西

回答只用在 playground 的頁面裡，**不寫進 `readerSignals`、`recommendations`，也不碰正式版的推薦流程**（`src/lib/recommend` 只被讀，不被改）。

| 我們知道的 | 改變什麼 |
| --- | --- |
| 這題選了 X | 結果頁先放 X 的兩層故事，其他選項放後面 |
| 這題跳過 | 每個選項一樣多，不猜他偏哪邊 |
| 他其他題的回答 | 「跟這個選項有關的故事」排序時，把他其他題選項的錨句當成次要的口味（權重 0.3），同分的時候比較貼近他的排前面 |
| 他所有最新的回答 | `/questions` 的「給你的故事」：每個回答過的選項錨句當成一票，用 `relevance()` 和 `mmr()`（`src/lib/recommend/match.ts`）在公開卡裡挑 8 張，一個作者最多 2 張，跳過的題不投票 |
| 他打開了「把我的故事也放在這裡」 | 不改變他看到的，只改變別人看到的（§6） |

排序只看錨句和卡片的向量，**不看任何人數**：不看哪張卡被讀過幾次、被共振幾次，也不看「選這個選項的人都讀了什麼」（`noPopularity.test.ts` 的原則，playground 的程式也照做）。比例只拿來顯示，不拿來排卡片。

## 9. 題目草稿（DRAFT，給方方和念誠改）

> **這是草稿。** 題目和選項要由團隊自己寫（11/26 定的），這裡只是先讓 playground 跑得起來。參考了 WMM（What Matters Most to You?）和 Stanford 的 Designing Your Life（Good Time Journal、Workview / Lifeview），也照方方的偏好：要具體、答得出來、能對到別人的故事，避開「最近讓你最有感觸的一個瞬間」這種太空、太像 AI 的問法，也避開雞湯。
>
> 檔案會是 `src/lib/playground/questions.ts`，人可以直接改字。改了選項的**錨句**以後要跑一次 `npx tsx scripts/playground/embedAnchors.ts` 重算向量（測試會擋住沒重算的錨句），只改題目、選項、引子的字不用。

每個選項有：

- **選項**：一行字，像人會點的那種話，短。
- **錨句**：兩句，都用繁體中文第一人稱，寫得像卡片讀出來的樣子，拿來找故事，畫面上**不顯示**。`insight` 是一句可能的體悟，`situation` 是處境的名詞。卡片的讀取（`readCard`）不管故事是什麼語言，比對用的欄位都寫成繁體中文，所以錨句只寫中文。
- **引子**：寫作頁的 placeholder，一個具體的小問題（中英）。

「先跳過，只想看看」（en `Skip, just looking`）每題都有，沒有錨句、沒有引子。

順序就是首頁出題的順序。

### Q1 `dream` 你現在有夢想嗎？ / Do you have a dream right now?

11/26 方方舉的例子，前三個選項照她的說法。

| id | 選項 | Option | 錨句 insight | 錨句 situation | 引子 |
| --- | --- | --- | --- | --- | --- |
| `working` | 一直有，正在往那裡努力 | I do, and I'm working toward it | 我知道自己想去哪裡，就算走得慢，每天做的事都在往那裡靠近 | 一邊工作或念書，一邊為想做很久的事做準備 | 你是怎麼確定就是它的？ / How did you know it was this one? |
| `not-started` | 有一個，但還沒開始 | I have one, but haven't started | 心裡一直放著一件想做的事，卻總是找到理由還沒開始 | 想做的事和現在的生活之間，還隔著錢、時間或家人的顧慮 | 是什麼讓你還在等？ / What are you still waiting for? |
| `searching` | 還沒找到，有點徬徨 | Not yet, and it unsettles me | 我還不知道自己想要什麼，看到別人有方向的時候會有點慌 | 畢業、換工作或剛結束一段日子，不確定下一步要往哪走 | 最近一次覺得徬徨，是在做什麼的時候？ / When did you last feel lost, and what were you doing? |
| `doubting` | 最近開始懷疑原本的夢想 | Lately I've started doubting it | 追了很久的目標，走近了才發現跟我原本想的不一樣 | 在原本想走的路上做了一陣子，開始想要不要繼續 | 是哪件事讓你開始懷疑？ / What made you start doubting it? |

### Q2 `idol` 你的偶像是誰？為什麼喜歡他？ / Who do you look up to, and why?

方方說她想要的就是這種題目。選項分的是「這個人離你多遠」，答案的細節留給故事。

| id | 選項 | Option | 錨句 insight | 錨句 situation | 引子 |
| --- | --- | --- | --- | --- | --- |
| `close` | 身邊的人，像家人或老師 | Someone close, like family or a teacher | 我最佩服的人就在身邊，他做事的樣子慢慢改變了我 | 家人、老師、前輩或朋友在生活裡的一個做法 | 他做過哪件事，你到現在還記得？ / What did they do that you still remember? |
| `maker` | 一個用作品說話的人 | Someone whose work speaks for them | 一個人的作品讓我看見事情原來可以這樣做，我也想試試看 | 創作者、運動員或創業者的作品和走過的路 | 他的哪個作品，你回去看了不只一次？ / Which of their work do you keep going back to? |
| `story` | 書裡或故事裡的人 | Someone from a book or a story | 故事裡一個角色的選擇，讓我知道自己也可以這樣選 | 小說、漫畫、電影或傳記裡的人物 | 他在故事裡做了什麼選擇？ / What choice did they make in the story? |
| `none` | 沒有特別的偶像 | I don't really have one | 我不太崇拜誰，比較相信自己慢慢摸索出來的方式 | 自己做決定，很少拿別人當榜樣 | 那你從誰身上學到最多？ / Then who have you learned the most from? |

### Q3 `lost-time` 最近一次做一件事做到忘了時間，是在做什麼？ / When did you last lose track of time, and what were you doing?

Designing Your Life 的 Good Time Journal：先找出什麼讓你投入，再談方向。比「你喜歡什麼」好答，因為問的是一件真的發生過的事。

| id | 選項 | Option | 錨句 insight | 錨句 situation | 引子 |
| --- | --- | --- | --- | --- | --- |
| `work` | 手上的工作或功課 | My work or my studies | 做擅長又在乎的事時，我會忘了時間，反而更有力氣 | 工作、研究或課業裡的一個專案 | 那天你在解決什麼問題？ / What were you working out that day? |
| `people` | 跟人聊天 | Talking with someone | 跟對的人聊天時，我會想得比一個人的時候更清楚 | 跟朋友、家人或剛認識的人聊了很久的一次對話 | 你們聊到哪裡，才發現時間過了？ / Where had the talk gone when you noticed the time? |
| `alone` | 一個人做喜歡的事 | Something I love, on my own | 一個人做喜歡的事的時候，我最像我自己 | 畫畫、寫字、運動、做菜這類一個人的時間 | 你做的時候，腦子裡在想什麼？ / What goes through your head while you do it? |
| `cant-recall` | 想不起來，最近好像沒有 | I can't remember, not lately | 我發現自己很久沒有投入過一件事，每天只是把事情做完 | 忙碌或疲倦的一段日子，生活被待辦事項塞滿 | 上一次有這種感覺，是什麼時候？ / When was the last time you felt it? |

### Q4 `changed-mind` 上一次改變一個重要的想法，是因為什麼？ / The last time you changed your mind about something important, what changed it?

這題直接對到卡片讀出來的「體悟」和「轉變」，最容易找到有體悟的故事（念誠會後補充說的「讀到有體悟的故事」）。

| id | 選項 | Option | 錨句 insight | 錨句 situation | 引子 |
| --- | --- | --- | --- | --- | --- |
| `someone` | 一個人說的話 | Something someone said | 一個人的一句話，讓我重新看一件以為已經想清楚的事 | 朋友、長輩或陌生人在某個時候說的一句話 | 他說了什麼？你那時怎麼回他？ / What did they say, and what did you say back? |
| `setback` | 一次失敗或挫折 | A failure or a setback | 一次失敗讓我放下原本的堅持，看見自己真正在意的東西 | 考試、工作、感情或計畫沒有照預期走 | 那件事之後，你做了什麼不一樣的事？ / What did you do differently after it? |
| `book` | 一本書、一部片或一堂課 | A book, a film or a class | 一本書或一堂課給了我原本沒有的看法，後來我照著改了做法 | 讀過的書、看過的電影或上過的課 | 是哪一段讓你停下來？ / Which part made you stop? |
| `slowly` | 自己慢慢想通 | I worked it out slowly | 沒有特別的事件，是我一天一天慢慢想通的 | 很長一段時間裡，一個人反覆想同一件事 | 你是從什麼時候發現自己想法變了？ / When did you notice you had changed your mind? |

### Q5 `hard-choice` 遇到很難的決定時，你會先找誰？ / When a decision is hard, where do you turn first?

接到 11/26 念誠說的「想把想法搞清楚的人，也想參考處境相似的人怎麼做決定」。

| id | 選項 | Option | 錨句 insight | 錨句 situation | 引子 |
| --- | --- | --- | --- | --- | --- |
| `trusted` | 找一個信任的人聊 | Someone I trust | 把難的決定說給信任的人聽，說著說著我就知道自己要什麼 | 跟家人、朋友或前輩討論一個人生的選擇 | 你最近一次找他聊，是為了什麼？ / What did you last go to them about? |
| `myself` | 自己想，想清楚再說 | Myself, until it's clear | 重要的決定我習慣自己想清楚，再告訴別人 | 一個人面對升學、工作或感情的選擇 | 你想清楚的那一刻，是在哪裡？ / Where were you when it became clear? |
| `others` | 看看別人遇到時怎麼做 | How others handled it | 看到處境跟我相似的人怎麼選，我才比較敢做決定 | 查資料、讀別人的經驗、問走過同一條路的人 | 誰的經驗讓你下定決心？ / Whose story helped you decide? |
| `wait` | 先放著，等它過去 | I let it sit for a while | 有些決定我會先放著，時間到了答案自己會出來 | 一個還沒做的決定，先擱著過日子 | 有沒有一個決定，放著放著就有答案了？ / Was there a choice that answered itself in time? |

### Q6 `major` 你現在做的事，跟當初念的科系有關嗎？ / Is what you do now related to what you studied?

方方提到 Wendy 推薦的那本書第一頁就在問「大學念什麼，以後就得做什麼」。這題最容易出現讓人知道「自己在什麼位置」的比例。

| id | 選項 | Option | 錨句 insight | 錨句 situation | 引子 |
| --- | --- | --- | --- | --- | --- |
| `same-path` | 有，一路走過來 | Yes, the same path all along | 我一直走在念書時選的路上，越走越確定這是我要的 | 從科系一路做到相關的工作 | 你有沒有想過換一條路？ / Did you ever think of switching? |
| `detour` | 有一點關係，但繞了路 | Somewhat, after a detour | 繞了一段路才發現，以前學的東西用另一種方式回到我身上 | 畢業後換過方向，又跟本科有了交集 | 繞路的那段時間，你在做什麼？ / What were you doing during the detour? |
| `unrelated` | 完全無關 | Not at all | 我現在做的事跟念的科系無關，是後來自己找到的 | 轉行、自學或在工作中發現新的方向 | 你是怎麼找到現在這件事的？ / How did you find what you do now? |
| `studying` | 還在念書 | I'm still studying | 我還在念書，不確定念的東西以後會不會用到 | 大學或研究所，對未來的工作還沒有把握 | 你選這個科系的時候，在想什麼？ / What were you thinking when you chose it? |

## 10. 空的、人少的時候

playground 開始時，公開卡大概只有幾十張，回答的人也少，以下每種狀況都要有畫面。

| 狀況 | 畫面 |
| --- | --- |
| 回答不到 10 人 | 不顯示比例，寫「目前 7 人回答，滿 10 人後會顯示比例」 |
| 某選項不到 3 人 | 那一行寫「少數」 |
| 還沒有人回答這題 | 已登入、回答了一個選項：「你是第一個回答的人」（伺服器把他自己的回答算進去，所以是「目前 1 人」那一刻）。沒登入：「還沒有其他人回答」，因為他的回答只在裝置上，不算數。比例那塊不出現 |
| 「跟你一樣的人」沒有卡 | 那一層換成引子和「寫下你的」，旁邊一行「還沒有人把故事放在這裡，你可以是第一個」 |
| 向量也找不到夠接近的卡（全部低於門檻） | 那一層不出現，不拿不相關的卡湊數。其他選項有故事就照常放 |
| 所有選項都沒有故事 | 只留比例、引子和「寫下你的」，加一個「去首頁看看」 |
| 全部題目都答完 | 首頁 band 消失，`/questions` 寫「6 題都答過了，過一陣子再回來看看想法有沒有變」 |
| 卡片向量還沒算好（剛發表） | 不影響第一層（連結和開關不靠向量），第二層等每天的 index 跑完才會出現 |
| 讀取失敗 | 用現有的 `LoadError`，回答本身照樣記下 |

## 11. 這個實驗怎樣算成功

找 20 到 40 位朋友，用兩到三週。每週一看一次，不用即時。

會看的數字（全部從已經存的資料算，不另外埋追蹤）：

- **每題的回答數和跳過比例**。某題跳過超過一半，那題要改寫。
- **入口**：`playgroundAnswers.source` 記第一次回答從哪裡來（`home`、`signup`、`share`、`questions`）。站內的入口在連結上標 `?from=`（首頁 band 是 `home`、註冊後是 `signup`、題目列表是 `questions`）；沒有標、而且是從別的網站來或沒有 referrer（LINE、IG 貼來的連結）就是 `share`；沒有標但從站內來（登入完回來）算 `questions`。註冊後那一題的跳過比例，回答「註冊後要不要先回答」。
- **從題目寫出來的卡**（`playgroundCardLinks`）：兩週內有 5 張以上公開或私人的卡，就算題目有幫到「不知道要寫什麼」的人。
- **打開「把我的故事也放在這裡」的人數**：已經在寫的人願不願意讓卡出現在選項底下。
- **重答的次數**（`history` 的長度）：題目像不像一門會回來的課。

要問朋友的三個問題（訪談或一則訊息）：

1. 答完以後，有沒有讀到一篇讓你覺得「這說的是我」的故事？
2. 有沒有哪一題讓你不舒服，或覺得在被調查？
3. 你覺得共振跟一週前比，有沒有變成別的東西？

第 3 題是念誠的擔心，答案如果多半是「有，變得像測驗」，就算數字好看也要停下來重想。

## 12. 11/26 還沒定的問題，這輪怎麼選

這輪的選擇都是為了測試，測完再決定正式版怎麼做。

| 還沒定的問題 | playground 的選擇 | 這樣選是想看什麼 |
| --- | --- | --- |
| 題目要問什麼、多開放？ | 6 題具體到點得下去的題目（§9），每題 4 個選項加跳過 | 具體的題目能不能同時好回答、又對得到故事 |
| 一題還是一系列？ | 一系列 6 題，固定順序，像課程，首頁一天最多出一題，不每天換新題 | 方方要的「系列」，加上念誠擔心的「一次不要太多」 |
| 誰先開口？ | 平台先問。使用者提問這輪不做 | 先看固定題目能不能讓故事之間有共同點，使用者提問留到下一輪測 |
| 註冊後要不要先回答？ | 註冊完出一題，跳過跟回答一樣大，只出一次 | 用跳過比例和之後有沒有讀故事，判斷這一步是入口還是門檻 |
| 共振要怎麼介紹自己？ | `/questions` 頁首一句「先回答一題，再看看跟你一樣、跟你不一樣的人怎麼寫」 | 試一個把「找到自己」和「找到同伴」放在一起的說法，朋友聽了有沒有感覺 |
| AI 還能做什麼？ | 只在幕後用：用現有的卡片向量找跟選項接近的故事。錨句由人寫，向量離線算好存成檔案，執行時不呼叫 OpenAI。畫面上沒有 AI 寫的字，也沒有推薦原因 | 幕後找故事夠不夠準，不夠準就改錨句，不改成讓 AI 說話 |
| 標題和標籤怎麼避免雞湯？ | 題目頁的卡片列表不顯示標籤，只有標題和摘要 | 少了標籤，方方會不會比較願意點陌生人的卡 |
| 「立體的人」要不要做？ | 這輪不做。回答以後可能是拼出一個人的其中一塊，但現在不畫 | 之後再談 |

## 13. 資料和路由

### Collections

兩個新的 collection，都只有伺服器用 Admin SDK 寫，Firestore rules 對 client 全部拒絕（預設拒絕就夠，但 `test/emulator/rules.emulator.test.ts` 要各加一個讀、寫都被拒的 case）。兩個都存 uid，所以都要加進 `src/server/domain/schema/registry.ts`（`collectAccountData()` 和匯出都從那裡來，`registry.test.ts` 會擋）。查詢都是等號條件，不需要新的複合索引，所以正式版不用部署 rules 或 indexes。

**`playgroundAnswers/{uid}_{questionId}`**

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `uid` | string | 回答的人 |
| `questionId` | string | `dream`、`idol`… |
| `optionId` | string \| null | null 是跳過 |
| `at` | Timestamp | 這次回答的時間 |
| `firstAt` | Timestamp | 第一次回答這題的時間 |
| `history` | `{ optionId: string \| null, at: Timestamp }[]` | 之前的回答，最多 12 筆，舊的在前，10 分鐘內改答不進 history |
| `shareStories` | boolean | 「把我的故事也放在這裡」，預設 false |
| `source` | `'home' \| 'signup' \| 'share' \| 'questions' \| 'device'` | 第一次回答從哪個入口來（`device` 是登入時併進來的） |
| `setVersion` | number | 題目檔的版本，改過選項的題目可以分開算 |

帳號刪除用 `rows`，以 `uid` 找。匯出時放一節，列題目、選項和時間。

**`playgroundCardLinks/{cardId}`**

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `cardId` | string | 卡片 |
| `authorId` | string | 卡片作者（寫入時檢查呼叫的人就是作者） |
| `questionId` | string | |
| `optionId` | string \| null | 跳過以後才寫的卡是 null，只連到題目 |
| `at` | Timestamp | |

只存卡片跟題目的連結，不存卡片的狀態。每次讀的時候重新讀卡片，決定能不能列出（公開、具名、已發表、不在垃圾桶、列得出來、沒有封鎖）。私人卡也可以有連結，只有作者自己看得到。卡片刪掉時連結留著也不會被列出，帳號刪除時以 `authorId` 用 `rows` 刪掉。

**裝置上**：`localStorage` `resonance:playground:answers` = `{ [questionId]: { optionId: string | null, at: string } }`；`resonance:playground:homeBandDay` 記今天首頁出過題沒有。

### 題目和錨句的檔案

- `src/lib/playground/questions.ts`：§9 的題目、選項、錨句、引子，`DRAFT` 註記放在檔案開頭。
- `src/lib/playground/anchors.json`：`scripts/playground/embedAnchors.ts` 離線算好的錨句向量，用 `embedModel()`（`text-embedding-3-large`，1536 維，跟卡片索引一樣），每筆記錨句文字的 hash 和模型。測試比對 hash，錨句改了沒重算就失敗。
- 執行時不呼叫 OpenAI。萬一之後需要，照 `.claude/rules/ai.md`：只在 server route、每次帶 timeout、route 釘在 `hnd1`。

### 找故事

`src/lib/playground/`（不放進 `src/lib/recommend`，正式版的推薦一行都不改）：

- 卡片來源：`cachedPublicPool`（公開卡的 insight 和 situation 向量）和 `cachedPoolStats`。
- 每個選項的錨句當成一張假的卡（一個 insight part、一個 situation part），用 `matchCards(…, against = pool)` 置中，`cardScore` 跟每張卡比分。分數低於 pool 的 `tau`（卡片兩兩比分的中位數）的不放。
- `mmr()`，一個作者最多 2 張，再過濾掉 `unlistedCard`、`thin`、`unlistedForStrangers`、垃圾桶、讀者自己的卡、跟讀者之間有封鎖的具名卡（匿名卡照 feed 規則保留）。卡片的呈現走現有的 `present` 路徑。

### API（`/api/playground/*`，旗標關掉時全部 404）

不放在 `/api/v1` 底下，所以不用改 OpenAPI、不影響 app。寫入用 `callApi`（Bearer），新的 rate limit bucket `playgroundAnswer`（每天 200 次）。

| Method | Path | 誰 | 做什麼 |
| --- | --- | --- | --- |
| GET | `/api/playground/questions` | 任何人 | 題目列表，已登入加上自己每題最新的回答 |
| GET | `/api/playground/questions/{qid}` | 任何人 | 比例（照 §4 第 3 步的門檻，算好才給：不到 10 人不給比例，不到 3 人的選項只給「少數」）、跳過人數、每個選項前 3 張的兩層故事和 `more`，已登入加上自己的回答、上一次的回答、`shareStories` |
| GET | `/api/playground/questions/{qid}/stories?option=&layer=same\|near&cursor=` | 任何人 | 一個選項的更多故事 |
| PUT | `/api/playground/answers/{qid}` | 已登入 | `{ optionId: string \| null, source }`，回答或跳過，200，回傳讀者這題的回答（`optionId`、`at`、`previous`、`shareStories`），頁面直接用它 |
| PATCH | `/api/playground/answers/{qid}` | 已登入 | `{ shareStories: boolean }`，204 |
| DELETE | `/api/playground/answers/{qid}` | 已登入 | 收回這題的回答（history 一起刪），204 |
| POST | `/api/playground/answers/claim` | 已登入 | `{ answers: { questionId, optionId, at }[] }`，裝置上的回答併進來，回傳併了幾筆 |
| PUT | `/api/playground/card-links/{cardId}` | 卡片作者 | `{ questionId, optionId }`，發表後由寫作頁呼叫，204 |
| DELETE | `/api/playground/card-links/{cardId}` | 卡片作者 | 從題目拿掉，204 |
| GET | `/api/playground/for-you` | 已登入 | 依最新回答挑的 8 張卡（§8） |

比例用 Firestore 的 `count()` 聚合查詢（`questionId ==`、`optionId ==`），每個 instance 快取 60 秒。不另外存計數，所以帳號刪除後比例自然跟著變。

### 頁面

| 路徑 | 說明 |
| --- | --- |
| `src/app/[locale]/(app)/questions/page.tsx` | 題目列表、給你的故事 |
| `src/app/[locale]/(app)/questions/[id]/page.tsx` | 一題：題目、選項、結果、兩層故事、其他選項、寫下你的 |
| `/home` | 最上面的題目 band（旗標關掉時不 render） |
| `/write?question=&option=` | 寫作頁標題上方的一行和 placeholder，發表步驟的一行 |
| `/card/[slug]` | 有連結的公開具名卡，標題上方一行回到題目（client 讀） |
| 註冊 | `afterSignupPath` 在旗標開著、沒有 `next` 時，改去 `/questions/dream?from=signup` |

三個頁面在旗標關掉時都 `notFound()`。文案照 `.claude/rules/copy.md`，一句話或片語不加句號，中英文都一樣。畫面照 `resonance-ui`、`designs/DESIGN.md`、`layout.md`（手機是 band，平板是寬邊距裡的卡片，沒有陰影、沒有 bottom sheet，一支筆，只用色盤裡的顏色）。
