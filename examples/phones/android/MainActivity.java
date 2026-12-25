package com.example.chat;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** The chat of examples/compare, as an Android app. build.sh writes which version it is. */
public class MainActivity extends Activity {
  private static final String[] SAYS = {
    "Did you book the cabin?", "Yes, two nights by the lake.", "Perfect. Who drives?",
    "I can take four people.", "Then we need one more car.", "Ana said she can bring hers.",
    "Great, that makes eight of us.", "What about food?", "I will do the shopping on Friday.",
    "Can you get coffee too?", "Of course. The good one.", "Is there a grill at the cabin?",
    "There is, but bring charcoal.", "Noted. What time do we leave?", "Early. The road gets busy.",
    "Seven?", "Let us say six.", "That is very early…", "You can sleep in the car.",
    "Fine. I will bring a pillow.",
  };

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    setTitle("Weekend trip");
    // example://chat?messages=60
    String written =
        getIntent().getData() == null ? null : getIntent().getData().getQueryParameter("messages");
    int count = written == null ? 20 : Integer.parseInt(written);

    LinearLayout column = new LinearLayout(this);
    column.setOrientation(LinearLayout.VERTICAL);
    column.setPadding(px(12), px(12), px(12), px(12));
    for (int left = count - 1; left >= 0; left--) {
      String text = left == 0 ? "See you at six!" : SAYS[(count - 1 - left) % SAYS.length];
      column.addView(bubble(text, left % 3 == 1));
    }

    ScrollView list =
        new ScrollView(this) {
          // The bug: the list doesn't listen to a finger.
          @Override
          public boolean onInterceptTouchEvent(MotionEvent event) {
            return Version.FIXED && super.onInterceptTouchEvent(event);
          }

          @Override
          public boolean onTouchEvent(MotionEvent event) {
            return Version.FIXED && super.onTouchEvent(event);
          }
        };
    list.setId(R.id.messages);
    list.addView(column);
    Runnable toTheEnd = () -> list.post(() -> list.scrollTo(0, column.getHeight()));

    EditText field = new EditText(this);
    field.setId(R.id.field);
    field.setHint("Type a message…");
    field.setSingleLine(true);
    Button send = new Button(this);
    send.setId(R.id.send);
    send.setText("Send");
    send.setAllCaps(false);
    send.setOnClickListener(
        view -> {
          column.addView(bubble(field.getText().toString(), true));
          field.setText("");
          getSystemService(InputMethodManager.class).hideSoftInputFromWindow(field.getWindowToken(), 0);
          toTheEnd.run();
        });
    LinearLayout footer = new LinearLayout(this);
    footer.addView(field, new LinearLayout.LayoutParams(0, -2, 1));
    footer.addView(send);

    LinearLayout screen = new LinearLayout(this);
    screen.setOrientation(LinearLayout.VERTICAL);
    screen.setFitsSystemWindows(true);
    screen.setBackgroundColor(Color.rgb(243, 244, 246));
    screen.addView(list, new LinearLayout.LayoutParams(-1, 0, 1));
    screen.addView(footer);
    setContentView(screen);
    toTheEnd.run();
  }

  private View bubble(String text, boolean isMine) {
    TextView bubble = new TextView(this);
    bubble.setText(text);
    bubble.setTextSize(16);
    bubble.setTextColor(isMine ? Color.WHITE : Color.BLACK);
    bubble.setPadding(px(14), px(9), px(14), px(9));
    GradientDrawable shape = new GradientDrawable();
    shape.setColor(isMine ? Color.rgb(37, 99, 235) : Color.WHITE);
    shape.setCornerRadius(px(18));
    bubble.setBackground(shape);
    LinearLayout.LayoutParams layout = new LinearLayout.LayoutParams(-2, -2);
    layout.gravity = isMine ? Gravity.END : Gravity.START;
    layout.bottomMargin = px(8);
    bubble.setLayoutParams(layout);
    // The way React Native passes on a `testID`.
    bubble.setAccessibilityDelegate(
        new View.AccessibilityDelegate() {
          @Override
          public void onInitializeAccessibilityNodeInfo(View view, AccessibilityNodeInfo info) {
            super.onInitializeAccessibilityNodeInfo(view, info);
            info.setViewIdResourceName("message");
          }
        });
    return bubble;
  }

  private int px(int dp) {
    return Math.round(dp * getResources().getDisplayMetrics().density);
  }
}
