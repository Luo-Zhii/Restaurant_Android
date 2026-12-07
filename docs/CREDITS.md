# Nguồn ảnh món ăn

Ảnh minh hoạ món trong dữ liệu mẫu (`server/seed-assets/dishes/`) lấy từ Wikimedia Commons theo giấy phép tự do (CC0, Public domain, CC BY, CC BY-SA). Ảnh đã thu nhỏ về chiều rộng 640px, không chỉnh sửa gì khác.

| File | Ảnh gốc | Tác giả | Giấy phép |
|---|---|---|---|
| amuse.jpg | [Amuse-bouche, L'Anthocyane, Lannion (85948).jpg](https://commons.wikimedia.org/wiki/File:Amuse-bouche,_L%27Anthocyane,_Lannion_(85948).jpg) | Syced | CC0 |
| bao-ngu.jpg | [Buddha jumps over the wall at Jingrong (20161203135907).jpg](https://commons.wikimedia.org/wiki/File:Buddha_jumps_over_the_wall_at_Jingrong_(20161203135907).jpg) | N509FZ | CC BY-SA 4.0 |
| bo-uc.jpg | [Beef Steak in Black Pepper Sauce.jpg](https://commons.wikimedia.org/wiki/File:Beef_Steak_in_Black_Pepper_Sauce.jpg) | Ceeseven | CC BY-SA 4.0 |
| ca-phe.jpg | [Vietnamese Hot Drip Coffee - The Big Bowl.jpg](https://commons.wikimedia.org/wiki/File:Vietnamese_Hot_Drip_Coffee_-_The_Big_Bowl.jpg) | Andy Li | CC0 |
| ca-tuyet.jpg | [Steamed fish with soy sauce.jpg](https://commons.wikimedia.org/wiki/File:Steamed_fish_with_soy_sauce.jpg) | Geoffreyrabbit | CC BY-SA 4.0 |
| chanh-day.jpg | [Cocktail of passion fruit juice and watermelon juice in a glass.jpg](https://commons.wikimedia.org/wiki/File:Cocktail_of_passion_fruit_juice_and_watermelon_juice_in_a_glass.jpg) | B722N | CC BY-SA 4.0 |
| che-hat-sen.jpg | [Sweet rice with lotus seed.jpg](https://commons.wikimedia.org/wiki/File:Sweet_rice_with_lotus_seed.jpg) | Daniela Eftimova | CC BY-SA 4.0 |
| com-chien.jpg | [Pineapple fried rice at Banana Leaf in Milpitas, California.jpg](https://commons.wikimedia.org/wiki/File:Pineapple_fried_rice_at_Banana_Leaf_in_Milpitas,_California.jpg) | Grendelkhan | CC BY-SA 4.0 |
| flan.jpg | [Homemade Flan.jpg](https://commons.wikimedia.org/wiki/File:Homemade_Flan.jpg) | Cary Bass | CC BY-SA 2.5 |
| foie-gras.jpg | [Restaurant Argi-Eder - Foie gras de canard poêlé.jpg](https://commons.wikimedia.org/wiki/File:Restaurant_Argi-Eder_-_Foie_gras_de_canard_po%C3%AAl%C3%A9.jpg) | Tangopaso | Public domain |
| fondant.jpg | [Chocolate Fondant.jpg](https://commons.wikimedia.org/wiki/File:Chocolate_Fondant.jpg) | FotoosVanRobin from Netherlands | CC BY-SA 2.0 |
| goi-cuon.jpg | [Spring rolls with peanut sauce.jpg](https://commons.wikimedia.org/wiki/File:Spring_rolls_with_peanut_sauce.jpg) | T.Tseng | CC BY 2.0 |
| pho-bo.jpg | [Noodle soup beef Pho.jpg](https://commons.wikimedia.org/wiki/File:Noodle_soup_beef_Pho.jpg) | Pannet | CC BY 4.0 |
| salad.jpg | [Small Salad Bowl - One Market, One Garden Brighton 2025-04-02.jpg](https://commons.wikimedia.org/wiki/File:Small_Salad_Bowl_-_One_Market,_One_Garden_Brighton_2025-04-02.jpg) | Andy Li | CC0 |
| so-diep.jpg | [Pan Seared Scallops from the Elora Mill Hotel Restaurant.jpg](https://commons.wikimedia.org/wiki/File:Pan_Seared_Scallops_from_the_Elora_Mill_Hotel_Restaurant.jpg) | Gogerr | CC BY-SA 4.0 |
| tom-hum.jpg | [Lobster Thermidor.jpg](https://commons.wikimedia.org/wiki/File:Lobster_Thermidor.jpg) | thefoodplace.co.uk | CC BY 2.0 |
| tra.jpg | [Teapot and cup at café Fly Fusion.jpg](https://commons.wikimedia.org/wiki/File:Teapot_and_cup_at_caf%C3%A9_Fly_Fusion.jpg) | JIP | CC BY-SA 4.0 |
| vang-do.jpg | [Wine being poured into a glass.jpg](https://commons.wikimedia.org/wiki/File:Wine_being_poured_into_a_glass.jpg) | Fabio Ingrosso | CC BY 2.0 |
| vang-trang.jpg | [Red and white wine in glass.jpg](https://commons.wikimedia.org/wiki/File:Red_and_white_wine_in_glass.jpg) | André Karwath | CC BY-SA 2.5 |
| vit-quay.jpg | [Roast duck fs.JPG](https://commons.wikimedia.org/wiki/File:Roast_duck_fs.JPG) | Chensiyuan | CC BY-SA 3.0 |
| wagyu.jpg | [Hitachi Beef on the dish.jpg](https://commons.wikimedia.org/wiki/File:Hitachi_Beef_on_the_dish.jpg) | Miyuki Meinaka | CC BY-SA 4.0 |

# Model AI

| File | Nguồn | Giấy phép | Ghi chú |
|---|---|---|---|
| `android/app/src/main/assets/mobilefacenet.tflite` (5,0 MB, SHA-256 `d8ba40c0127fb8ca9917e8fddc79bbbda063657bc92a496d34da0bc8a760443b`) | [syaringan357/Android-MobileFaceNet-MTCNN-FaceAntiSpoofing](https://github.com/syaringan357/Android-MobileFaceNet-MTCNN-FaceAntiSpoofing) — file `app/src/main/assets/MobileFaceNet.tflite`, nhánh `master` | MIT (Copyright (c) 2019 syaringan357) | MobileFaceNet (Chen et al., 2018). Đầu vào 112×112 RGB chuẩn hoá `(x − 127.5) / 128`, đầu ra embedding 192 chiều. App chạy bằng LiteRT 1.4.2, chuẩn hoá L2 trước khi gửi server (`face_model = "mobilefacenet-192"`). |

Phát hiện khuôn mặt + xác suất mở mắt (kiểm tra người thật) và đọc QR dùng ML Kit bản bundled của Google (điều khoản ML Kit), không phải model tự huấn luyện.
