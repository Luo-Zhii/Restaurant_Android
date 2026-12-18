#!/bin/sh
# Build file APK rồi chép vào server/public/download để điện thoại tải về qua trang gọi món.
set -e
cd "$(dirname "$0")"
./gradlew assembleDebug
mkdir -p ../server/public/download
cp app/build/outputs/apk/debug/app-debug.apk ../server/public/download/pho-co-truyen.apk
echo ""
echo "Xong! Tren dien thoai, mo trang goi mon va bam 'Tai app Android'"
echo "(hoac vao thang <dia chi server>/download/pho-co-truyen.apk), roi cai dat."