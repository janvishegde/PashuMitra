# ruff: noqa: E501
"""Development-only SAMPLE knowledge base so the Ask feature can answer in en/kn/hi.

THIS IS NOT VETERINARY-REVIEWED CONTENT. It is short, general, low-risk husbandry text written
for demos. It is stored as VERIFIED only so retrieval will use it, with ``reviewed_by`` saying
so, and every citation shows the "SAMPLE" title. Replace it with real, licensed, vet-approved
documents (MV-5.7) before any real use. Run: python -m app.services.seed_knowledge
"""

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_session_factory
from app.models.knowledge import KnowledgeSource
from app.services.rag.ingest import SourceMeta, create_source, ingest_document, set_review_status

PUBLISHER = "PashuMitra SAMPLE text (not reviewed by a veterinarian)"
REVIEWER = "DEMO-SAMPLE: not a veterinarian"

TEXTS: dict[str, tuple[str, str]] = {
    "en": (
        "SAMPLE general cattle care (English)",
        """Fever and not eating
A cow with fever, who is not eating or not chewing the cud, is unwell. Keep her in shade with clean water and call a veterinarian the same day. Do not give any medicine without a veterinarian.

Low milk
Milk can drop because of heat, poor feed, little water, stress, or illness. Give clean water all day, balanced feed and green fodder, and keep the shed cool. If milk stays low for more than two days or the udder is hot or swollen, call a veterinarian.

Clean milking
Wash hands and the udder before milking and keep the milking place clean and dry. Dirty milking can cause udder infection, so see a veterinarian if milk has clots or blood.

Feeding
Give green fodder, dry fodder, and a mineral mixture every day. Change feed slowly over several days. Always keep fresh water available.

Calf care
Give the newborn calf its mother's first milk (colostrum) within one hour after birth. Keep the calf warm, dry and clean, and ask a veterinarian about deworming.

Vaccination
Ask your local veterinarian for the vaccination schedule, including foot and mouth disease. Keep a record of every vaccination date in the app.

Foot and mouth disease signs
Drooling, blisters in the mouth or on the feet, and limping can be signs of a contagious disease. Separate the animal from the herd and call a veterinarian immediately.""",
    ),
    "kn": (
        "ಮಾದರಿ ಸಾಮಾನ್ಯ ಹಸು ಆರೈಕೆ (ಕನ್ನಡ)",
        """ಜ್ವರ ಮತ್ತು ಮೇವು ತಿನ್ನದಿರುವುದು
ಜ್ವರ ಇರುವ, ಮೇವು ತಿನ್ನದ ಅಥವಾ ಮೆಲುಕು ಹಾಕದ ಹಸು ಅಸ್ವಸ್ಥವಾಗಿದೆ. ಅದನ್ನು ನೆರಳಿನಲ್ಲಿ ಶುದ್ಧ ನೀರಿನೊಂದಿಗೆ ಇಟ್ಟು ಅದೇ ದಿನ ಪಶುವೈದ್ಯರನ್ನು ಕರೆಯಿರಿ. ಪಶುವೈದ್ಯರ ಸಲಹೆ ಇಲ್ಲದೆ ಯಾವುದೇ ಔಷಧಿ ಕೊಡಬೇಡಿ.

ಹಾಲು ಕಡಿಮೆ ಕೊಡುವುದು
ಬಿಸಿಲು, ಕಳಪೆ ಮೇವು, ನೀರಿನ ಕೊರತೆ, ಒತ್ತಡ ಅಥವಾ ರೋಗದಿಂದ ಹಾಲು ಕಡಿಮೆಯಾಗಬಹುದು. ದಿನವಿಡೀ ಶುದ್ಧ ನೀರು, ಸಮತೋಲಿತ ಆಹಾರ ಮತ್ತು ಹಸಿರು ಮೇವು ಕೊಡಿ, ಕೊಟ್ಟಿಗೆಯನ್ನು ತಂಪಾಗಿಡಿ. ಎರಡು ದಿನಕ್ಕಿಂತ ಹೆಚ್ಚು ಕಾಲ ಹಾಲು ಕಡಿಮೆಯಾಗಿದ್ದರೆ ಅಥವಾ ಕೆಚ್ಚಲು ಬಿಸಿಯಾಗಿ ಊದಿಕೊಂಡಿದ್ದರೆ ಪಶುವೈದ್ಯರನ್ನು ಕರೆಯಿರಿ.

ಸ್ವಚ್ಛ ಹಾಲು ಕರೆಯುವುದು
ಹಾಲು ಕರೆಯುವ ಮೊದಲು ಕೈ ಮತ್ತು ಕೆಚ್ಚಲನ್ನು ತೊಳೆಯಿರಿ, ಜಾಗವನ್ನು ಸ್ವಚ್ಛ ಮತ್ತು ಒಣಗಿಡಿ. ಕೊಳಕು ಕೆಚ್ಚಲಿನ ಸೋಂಕಿಗೆ ಕಾರಣವಾಗಬಹುದು. ಹಾಲಿನಲ್ಲಿ ಗಂಟು ಅಥವಾ ರಕ್ತ ಇದ್ದರೆ ಪಶುವೈದ್ಯರನ್ನು ಕಾಣಿ.

ಆಹಾರ
ಪ್ರತಿದಿನ ಹಸಿರು ಮೇವು, ಒಣ ಮೇವು ಮತ್ತು ಖನಿಜ ಮಿಶ್ರಣ ಕೊಡಿ. ಆಹಾರವನ್ನು ಹಲವು ದಿನಗಳಲ್ಲಿ ನಿಧಾನವಾಗಿ ಬದಲಿಸಿ. ಯಾವಾಗಲೂ ತಾಜಾ ನೀರು ಇರಲಿ.

ಕರುವಿನ ಆರೈಕೆ
ಹುಟ್ಟಿದ ಕರುವಿಗೆ ಒಂದು ಗಂಟೆಯೊಳಗೆ ತಾಯಿಯ ಮೊದಲ ಹಾಲು (ಗಿಣ್ಣು) ಕುಡಿಸಿ. ಕರುವನ್ನು ಬೆಚ್ಚಗೆ, ಒಣಗಿ ಮತ್ತು ಸ್ವಚ್ಛವಾಗಿಡಿ. ಜಂತುನಾಶಕದ ಬಗ್ಗೆ ಪಶುವೈದ್ಯರನ್ನು ಕೇಳಿ.

ಲಸಿಕೆ
ಕಾಲು ಬಾಯಿ ರೋಗದ ಲಸಿಕೆ ಸೇರಿದಂತೆ ಲಸಿಕೆ ವೇಳಾಪಟ್ಟಿಗಾಗಿ ನಿಮ್ಮ ಸ್ಥಳೀಯ ಪಶುವೈದ್ಯರನ್ನು ಕೇಳಿ. ಪ್ರತಿ ಲಸಿಕೆಯ ದಿನಾಂಕವನ್ನು ಅಪ್ಲಿಕೇಶನ್‌ನಲ್ಲಿ ದಾಖಲಿಸಿ.

ಕಾಲು ಬಾಯಿ ರೋಗದ ಲಕ್ಷಣಗಳು
ಜೊಲ್ಲು ಸುರಿಯುವುದು, ಬಾಯಿ ಅಥವಾ ಕಾಲಿನಲ್ಲಿ ಗುಳ್ಳೆಗಳು ಮತ್ತು ಕುಂಟುವುದು ಹರಡುವ ರೋಗದ ಲಕ್ಷಣವಾಗಿರಬಹುದು. ಪ್ರಾಣಿಯನ್ನು ಹಿಂಡಿನಿಂದ ಬೇರ್ಪಡಿಸಿ ತಕ್ಷಣ ಪಶುವೈದ್ಯರನ್ನು ಕರೆಯಿರಿ.""",
    ),
    "hi": (
        "नमूना सामान्य गाय देखभाल (हिन्दी)",
        """बुखार और चारा न खाना
जिस गाय को बुखार हो, जो चारा न खा रही हो या जुगाली न कर रही हो, वह बीमार है। उसे छाँव में साफ़ पानी के साथ रखें और उसी दिन पशु चिकित्सक को बुलाएँ। पशु चिकित्सक की सलाह के बिना कोई दवा न दें।

दूध कम होना
गर्मी, खराब चारा, पानी की कमी, तनाव या बीमारी से दूध कम हो सकता है। दिन भर साफ़ पानी, संतुलित आहार और हरा चारा दें और शेड को ठंडा रखें। दो दिन से ज़्यादा दूध कम रहे या थन गर्म और सूजा हो तो पशु चिकित्सक को बुलाएँ।

साफ़ दूध दुहना
दूध दुहने से पहले हाथ और थन धोएँ और जगह साफ़ व सूखी रखें। गंदगी से थन में संक्रमण हो सकता है। दूध में थक्के या खून हो तो पशु चिकित्सक को दिखाएँ।

आहार
रोज़ हरा चारा, सूखा चारा और खनिज मिश्रण दें। आहार धीरे-धीरे कई दिनों में बदलें। ताज़ा पानी हमेशा रखें।

बछड़े की देखभाल
नवजात बछड़े को जन्म के एक घंटे के भीतर माँ का पहला दूध (खीस) पिलाएँ। बछड़े को गर्म, सूखा और साफ़ रखें। कृमिनाशक के बारे में पशु चिकित्सक से पूछें।

टीकाकरण
मुँहपका खुरपका रोग के टीके सहित टीकाकरण के कार्यक्रम के लिए अपने स्थानीय पशु चिकित्सक से पूछें। हर टीके की तारीख ऐप में दर्ज करें।

मुँहपका खुरपका रोग के लक्षण
लार टपकना, मुँह या खुरों में छाले और लंगड़ाना फैलने वाली बीमारी के लक्षण हो सकते हैं। पशु को झुंड से अलग करें और तुरंत पशु चिकित्सक को बुलाएँ।""",
    ),
}


def seed_knowledge(db: Session) -> int:
    """Idempotent: adds each missing language's sample source. Returns how many were added."""
    added = 0
    existing = {s.title for s in db.scalars(select(KnowledgeSource))}
    for lang, (title, text) in TEXTS.items():
        if title in existing:
            continue
        source = create_source(
            db, SourceMeta(title=title, publisher=PUBLISHER, version="sample-1", language=lang)
        )
        ingest_document(db, source.source_id, text)
        set_review_status(db, source.source_id, "VERIFIED", REVIEWER)
        added += 1
    db.commit()
    return added


def main() -> None:
    with get_session_factory()() as session:
        print(f"added {seed_knowledge(session)} sample sources")


if __name__ == "__main__":
    main()
