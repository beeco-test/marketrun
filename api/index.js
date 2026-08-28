const axios = require('axios');

// 1. 네이버 클라우드 OCR [API Gateway 연동]에서 복사한 값 넣기
const CLOVA_OCR_URL = "http://clovaocr-api-kr.ncloud.com/external/v1/57429/cb79690af12081d239dc45755282c19307a9e0406fcbe71b566a8a25bda8145d";
const CLOVA_SECRET_KEY = "QW5zc3VHelJUS1Z1TFhtek55bnJwdk1wVEFzWU9ueVA=";

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    const userRequest = req.body?.userRequest;
    
    // 카카오에서 보낸 이미지 URL 추출
    let imageUrl = "";
    if (userRequest?.params?.receipt_image) {
      try {
        const parsed = JSON.parse(userRequest.params.receipt_image);
        imageUrl = parsed.url || userRequest.params.receipt_image;
      } catch (e) {
        imageUrl = userRequest.params.receipt_image;
      }
    } else if (userRequest?.params?.media?.url) {
      imageUrl = userRequest.params.media.url;
    }

    if (!imageUrl || typeof imageUrl !== 'string' || !imageUrl.startsWith('http')) {
      return res.status(200).json(makeKakaoResponse("영수증 사진을 인식하지 못했습니다. 종이 영수증 사진을 촬영하여 전송해 주세요."));
    }

    // 2. 네이버 CLOVA OCR 호출 (일반/템플릿 공용)
    const ocrData = {
      version: "V2",
      requestId: `req_${Date.now()}`,
      timestamp: Date.now(),
      images: [
        {
          format: "jpg",
          name: "receipt_img",
          url: imageUrl
        }
      ]
    };

    const ocrRes = await axios.post(CLOVA_OCR_URL, ocrData, {
      headers: {
        'X-OCR-SECRET': CLOVA_SECRET_KEY,
        'Content-Type': 'application/json'
      },
      timeout: 4500
    });

    const fields = ocrRes.data?.images?.[0]?.fields || [];
    const fullText = fields.map(f => f.inferText).join(' ');

    // 3. 5,000원 이상 금액 판독 로직
    const numbers = fullText.replace(/,/g, '').match(/\d{4,8}/g) || [];
    const foundValidAmount = numbers.some(num => parseInt(num, 10) >= 5000 && parseInt(num, 10) <= 2000000);

    if (!foundValidAmount && !fullText.includes("5,000") && !fullText.includes("5000")) {
      return res.status(200).json(makeKakaoResponse("❌ 인증 실패\n\n결제 금액이 5,000원 미만이거나 영수증 금액이 흐릿합니다.\n영수증 전체가 선명하게 보이도록 다시 찍어주세요."));
    }

    // 4. 인증 성공 응답
    const successMsg = 
      "🎉 영수증 인증 성공! (5,000원 이상 사용 확인)\n\n" +
      "전통시장에서 따뜻한 온기를 나누어주어 고맙네!\n\n" +
      "📍 [STAGE 6 어물전 미션 암호]\n" +
      "어물전 사장님을 찾아가 아래 암호를 말씀하세요:\n" +
      "\"행수님의 싱싱한 물건을 찾으러 왔소!\"";

    return res.status(200).json(makeKakaoResponse(successMsg));

  } catch (err) {
    console.error("OCR API Call Error:", err.response?.data || err.message);
    return res.status(200).json(makeKakaoResponse("영수증 판독 중 오류가 발생했습니다. 다시 촬영해 전송해 주세요."));
  }
};

function makeKakaoResponse(text) {
  return {
    version: "2.0",
    template: {
      outputs: [
        {
          simpleText: {
            text: text
          }
        }
      ]
    }
  };
}
