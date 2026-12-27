# Swarmer: Türkçe kullanım

Bir tarayıcı oyununu gerçek bir agent sürüsüne yaptıran Claude Code skill'i. Agentlar tek klasörü, tek iş panosunu ve tek saati paylaşır. Süre dolunca klasör donar; o an içinde ne varsa oyun odur. Sonra oynarsın, ne istediğini söylersin, sonraki sprint aynı oyunun üstüne kurar.

Fikir, [1 vs 10 vs 100 Opus 5.6 Agents Build the Same Game](https://www.youtube.com/watch?v=sP_5IYKaXl0) videosundaki deneyden geliyor.

## Kurulum

Gerekenler: Node 22+, git, Chrome veya Edge, Claude Code. Başka paket yok.

```bash
git clone https://github.com/Egecan33/swarmer
node swarmer/skills/swarmer/engine/swarm.mjs install
```

Sonra yeni bir oturumda anlatman yeter: *"swarmer ile 100 agentlı, 1 saatlik bir oyun yap: ..."*

## Modlar

| Mod | Nasıl çalışır | Kabaca harcama (Opus 5.6, 1 saat) |
|---|---|---|
| **100** | 100 agent bir saat boyunca aynı anda | API fiyatıyla ~1.800 $, 200 $'lık planda haftalık limitin ~%37'si |
| **1000** | 1000 farklı agent, 250'şer kişilik vardiyayla. Her biri işini yapar, yerini taze bir agenta bırakır | ~4.500 $, haftalık limitin ~%92'si |
| 1000 aynı anda | `--concurrent 1000`. Çok güçlü bilgisayar ister | ~18.000 $, haftalık limitin ~3,7 katı |
| Küçük | `--agents 5 --hours 20` gibi | ~1.800 $ |

Harcamalar videonun kendi rakamlarından (agent başına saatte 18 $) hesaplanmış kaba tahminlerdir. `--max-usd 500` gibi bir sınır koyarsan merkez o noktada oyunu düzgünce indirip dondurur.

Süre agent sayısından bağımsızdır: varsayılan 1 saat, `--hours 3` ya da `--minutes 90` ile değişir.

## Bir sprintin akışı

| Süre | Aşama | Ne olur |
|---|---|---|
| %0-8 | Plan | Yönetmen agent oyunu, ortak sözleşmeyi (isimler, birimler, olaylar) ve takımları yazar. Liderler iş listelerini çıkarır |
| %8-72 | Yapım | Önce basit şekillerle baştan sona oynanan bir oyun, sonra her parçanın gerçeği |
| %72-92 | Cila | Yeni özellik yok, başlanmamış olanlar kesilir |
| %92-100 | İniş | Sadece onarım |
| Bitiş | Donma | `releases/sprint-01` |

## 1000 agent birbirinin ayağına basmadan nasıl çalışıyor

- **İş panosu.** Herkes `team N next` ile sıradaki işi alır. Bir iş iki kişiye verilmez, sessiz kalan agentın işi panoya döner, pano boşalınca agentlar oyunu eleştirmen gibi oynar.
- **Paylaşılan dosyaya kimse dokunmaz.** Oyuna eklenen her şey kendi klasöründe bir `part.js`'tir ve kendiliğinden yüklenir. Hata veren parça kapatılır, oyun çalışmaya devam eder.
- **Dosya sahipliği.** Bir dosyayı yazmadan önce alırsın; başkasındaysa sahibine yazarsın. Ayrı süreç modunda bunu merkez zorunlu tutar.
- **Mesajlar takımda kalır.** Herkese yalnızca yönetmen, birleştirici ve liderler yazabilir.
- **Her dakika kayıt, üç dakikada bir açılış testi.** Son sürüm açılmıyorsa donan sürüm, açılan son sürümdür.
- **Kendi gözüyle kontrol.** `shot` görünmeyen bir tarayıcıda oyunu açar, tuşa basar, fareyi ve sahte bir oyun kolunu kullanır, resim ve hata listesi verir.
- **Bedava araçlar.** Agentlar ücretsiz araç indirebilir, ama merkez önce indirme + kurulum + kullanım süresini kalan süreyle karşılaştırır. Sığmıyorsa cevap hayırdır. Bir kişi indirir, herkes kullanır.

## Elle kullanım

```sh
node skills/swarmer/engine/swarm.mjs doctor
node skills/swarmer/engine/swarm.mjs plan --agents 1000 --hours 1
node skills/swarmer/engine/swarm.mjs new oyunum --brief fikir.md
node skills/swarmer/engine/swarm.mjs sprint oyunum --agents 100 --hours 1
node skills/swarmer/engine/swarm.mjs hub oyunum        # saat, pano ve canlı panel
node skills/swarmer/engine/swarm.mjs play oyunum           # donmuş sürümü oyna
node skills/swarmer/engine/swarm.mjs headless oyunum --yes   # uygulama olmadan, ayrı süreçlerde
```

`headless` için bir kez `claude auth login` gerekir. Uygulama içinde skill, agentları Workflow aracıyla başlatır ve ek giriş istemez.

Uygulama içinde bir workflow aynı anda en çok 16 agent çalıştırır; `sprint` bu yüzden sürüyü birkaç workflow'a böler. Yeni oturumun ortamında `CLAUDE_CODE_WORKFLOW_MAX_CONCURRENT_AGENTS=250` varsa tek workflow 250 agent taşır.

## Test

```sh
node test/test.mjs             # kurallar, kayıt, donma, tarayıcı
node test/test.mjs load 1000   # merkeze 1000 sahte agent (yapay zekâ harcamaz)
```
