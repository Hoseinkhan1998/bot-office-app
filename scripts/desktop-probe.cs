// A small window for scripts/desktop-check.mjs: it never comes to the front, lies behind all others and closes by itself.
// Arguments: seconds until it closes, left, top, and "front" when its pointer is to be seen (still without the focus).
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

class Probe : Form {
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  readonly bool front;
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams { get { var it = base.CreateParams; it.ExStyle |= 0x08000000; return it; } }

  T Put<T>(T one, int left, int top, int width, string name) where T : Control {
    one.Left = left; one.Top = top; one.Width = width;
    if (one is Button || one is CheckBox || one is RadioButton || one is Label) one.Text = name; else one.AccessibleName = name;
    Controls.Add(one);
    return one;
  }

  Probe(int seconds, int left, int top, bool inFront) {
    front = inFront;
    Text = "Office probe"; ClientSize = new Size(440, 330); StartPosition = FormStartPosition.Manual; Location = new Point(left, top);
    var name = Put(new TextBox(), 12, 12, 200, "Name");
    Put(new TextBox { UseSystemPasswordChar = true, Text = "hidden-word" }, 12, 44, 200, "Password");
    Put(new TextBox(), 226, 44, 200, "Security code");
    var said = Put(new Label { AutoSize = false }, 12, 140, 410, "Nothing yet");
    Put(new Button(), 12, 76, 90, "Save").Click += (s, e) => { said.Text = "Saved " + name.Text; };
    Put(new Button(), 112, 76, 90, "Pay 20 $").Click += (s, e) => { said.Text = "Paid"; };
    Put(new CheckBox(), 12, 108, 200, "Newsletter");
    var cities = Put(new ListBox { Height = 90 }, 12, 170, 190, "Cities");
    for (var i = 1; i <= 30; i++) cities.Items.Add("City " + i);
    var colour = Put(new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList }, 226, 170, 190, "Colour");
    colour.Items.AddRange(new object[] { "Red", "Green", "Blue" });
    Put(new RadioButton(), 226, 200, 190, "Express").CheckedChanged += (s, e) => { said.Text = "Express chosen"; };
    var end = new Timer { Interval = seconds * 1000 };
    end.Tick += (s, e) => Close();
    end.Start();
  }

  protected override void OnShown(EventArgs e) { base.OnShown(e); SetWindowPos(Handle, front ? new IntPtr(-1) : new IntPtr(1), 0, 0, 0, 0, 0x13); }

  [STAThread] static void Main(string[] args) {
    Application.EnableVisualStyles();
    Application.Run(new Probe(int.Parse(args[0]), int.Parse(args[1]), int.Parse(args[2]), args.Length > 3));
  }
}
