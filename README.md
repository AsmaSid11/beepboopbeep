# 🔊 beepboopbeep

I was wondering how two devices could send each other a message without Wi-Fi or Bluetooth. Then I thought, what if they could just talk, like we do?

![two devices gossiping](assets/beep.gif)

Turns out they can, I'm only slightly late. It's called acoustic data transmission. It has been used for contactless payments (like Google’s Tez and ToneTag) and for underwater communication, where radio doesn’t travel far.

beepboopbeep is my small version of it: type a message on one device, and another hears it and turns it back into text. No Wi-Fi or Bluetooth carries the message.

[Try it live](https://beepboopbeep-phi.vercel.app/)

## Run it locally

```
npm install
npm run dev
```

## Limitations

It’s slow, and noise, distance or echo can break a message.
Anyone nearby can also record it, so don’t beep secrets.