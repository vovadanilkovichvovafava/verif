// Build the language-independent diagrams on macOS, from the Murr-sslip directory:
// swift ops/visuals.swift. The production server only reads compiled PNGs.
// Every data point below comes from the matching example in app/guides*.mjs.
import AppKit

typealias N = CGFloat
typealias Col = NSColor
typealias Path = NSBezierPath
func color(_ hex: Int) -> Col {
    Col(srgbRed: N(hex >> 16) / 255, green: N(hex >> 8 & 255) / 255,
        blue: N(hex & 255) / 255, alpha: 1)
}
let ink = color(0x252420), warm = color(0xe4d6bc), paper = color(0xfffcf3)
let rust = color(0xbb4829), melon = color(0xf19a74), peach = color(0xf1d1b3)
let sage = color(0xcbd6c3), forest = color(0x234f46), pale = color(0xeee7d7)
let gold = color(0xe7b75d), fog = color(0xd0dce1), dim = color(0xa19784)
let out = URL(fileURLWithPath: "app/visual", isDirectory: true)
try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
func paint(_ p: Path, _ c: Col?, _ edge: Col? = nil, _ w: N = 5) {
    if let c = c { c.setFill(); p.fill() }
    if let e = edge {
        p.lineWidth = w; p.lineJoinStyle = .round; p.lineCapStyle = .round
        e.setStroke(); p.stroke()
    }
}
func box(_ x:N,_ y:N,_ w:N,_ h:N,_ col:Col,_ r:N=0,_ edge:Col?=nil,_ lw:N=5) {
    paint(Path(roundedRect:NSRect(x:x,y:y,width:w,height:h),xRadius:r,yRadius:r),col,edge,lw)
}
func oval(_ x:N,_ y:N,_ rx:N,_ ry:N,_ c:Col,_ edge:Col?=nil,_ lw:N=5) {
    paint(Path(ovalIn:NSRect(x:x-rx,y:y-ry,width:rx*2,height:ry*2)),c,edge,lw)
}
func line(_ x:N,_ y:N,_ a:N,_ b:N,_ col:Col=ink,_ w:N=5) {
    let p=Path();p.move(to:.init(x:x,y:y));p.line(to:.init(x:a,y:b));paint(p,nil,col,w)
}
func polygon(_ points:[(N,N)],_ c:Col,_ edge:Col?=nil,_ lw:N=5){
    let p=Path()
    for (i,t) in points.enumerated(){ let a=NSPoint(x:t.0,y:t.1);if i==0{p.move(to:a)}else{p.line(to:a)}}
    p.close();paint(p,c,edge,lw)
}
func put(_ x:N,_ y:N,_ scale:N=1,_ angle:N=0,_ draw:()->Void){
    NSGraphicsContext.saveGraphicsState()
    let a=NSAffineTransform();a.translateX(by:x,yBy:y);a.rotate(byDegrees:angle);a.scale(by:scale);a.concat()
    draw(); NSGraphicsContext.restoreGraphicsState()
}
func text(_ s:String,_ x:N,_ y:N,_ size:N,_ c:Col=ink,_ font:String="HelveticaNeue-Medium"){
    let f = NSFont(name:font,size:size) ?? NSFont.systemFont(ofSize:size,weight:.medium)
    let t = NSAttributedString(string:s, attributes:[.font:f,.foregroundColor:c])
    let z=t.size()
    t.draw(at:NSPoint(x:x-z.width/2,y:y-z.height/2))
}
func arrow(_ x:N,_ y:N,_ len:N=100,_ col:Col=ink){
    line(x,y,x+len,y,col,9);line(x+len-29,y-27,x+len,y,col,9);line(x+len-29,y+27,x+len,y,col,9)
}
func ok(_ x:N,_ y:N,_ r:N=40,_ c:Col=forest){
    oval(x,y,r,r,c); line(x-r*0.49,y,x-r*0.14,y+r*0.37,paper,r*0.17)
    line(x-r*0.14,y+r*0.37,x+r*0.53,y-r*0.36,paper,r*0.17)
}
func spark(_ x:N,_ y:N,_ r:N,_ c:Col=rust){
    polygon([(x,y-r),(x+r*0.19,y-r*0.2),(x+r*0.78,y),(x+r*0.19,y+r*0.2),(x,y+r),(x-r*0.19,y+r*0.2),(x-r*0.78,y),(x-r*0.19,y-r*0.2)],c)
}
func panel(_ x:N,_ y:N,_ w:N,_ h:N,_ c:Col=paper,_ r:N=21){
    box(x+10,y+11,w,h,ink,r);box(x,y,w,h,c,r,ink,5)
}
func bars(_ x:N,_ y:N,_ w:N,_ c:Col=warm){
    for (i,k) in [1.0,0.83,0.57].enumerated(){box(x,y+N(i)*31,w*N(k),12,c,6)}
}
func doc(_ x:N,_ y:N,_ w:N,_ h:N,_ c:Col=paper){
    let a=w*0.23
    polygon([(x,y),(x+w-a,y),(x+w,y+a),(x+w,y+h),(x,y+h)],c,ink)
    polygon([(x+w-a,y),(x+w-a,y+a),(x+w,y+a)],warm,ink)
}
func search(_ x:N,_ y:N,_ r:N){
    line(x+r*0.64,y+r*0.64,x+r*1.35,y+r*1.35,ink,r*0.3)
    oval(x,y,r,r,paper.withAlphaComponent(0.35),ink,r*0.13)
}
func envelope(_ x:N,_ y:N,_ w:N,_ c:Col=paper) {
    let h = w*0.64
    box(x,y,w,h,c,16,ink)
    line(x+8,y+h-10,x+w/2,y+h*0.35,ink,4);line(x+w-8,y+h-10,x+w/2,y+h*0.35,ink,4)
    polygon([(x+3,y+8),(x+w-3,y+8),(x+w/2,y+h*0.59)],c)
    line(x+4,y+9,x+w/2,y+h*0.59);line(x+w-4,y+9,x+w/2,y+h*0.59)
}
func portrait(_ x:N,_ y:N,_ r:N,_ c:Col=forest){
    let p=Path(ovalIn:NSRect(x:x-r*1.35,y:y+r*0.36,width:r*2.7,height:r*1.94))
    NSGraphicsContext.saveGraphicsState()
    Path(rect:NSRect(x:x-r*1.5,y:y,width:r*3,height:r*1.47)).addClip()
    paint(p,c);NSGraphicsContext.restoreGraphicsState()
    oval(x,y-r*0.5,r*0.78,r*0.78,c)
}
func book(_ x:N,_ y:N,_ w:N,_ h:N,_ c:Col,_ state:Bool=false){
    box(x,y,w,h,c,12,ink)
    box(x+13,y+20,w-26,6,paper,3);box(x+13,y+35,w-26,6,paper,3)
    line(x+13,y+h-23,x+w-13,y+h-23,paper,6)
    if state {ok(x+w/2,y+h*0.55,24,ink)}
}
func cat(_ x:N,_ y:N,_ s:N,_ angle:N=0,_ eyes:N=0){
    put(x,y,s,angle){
        let face=Path();face.move(to:.init(x:-116,y:0))
        face.line(to:.init(x:-126,y:-117))
        face.curve(to:.init(x:-101,y:-130),controlPoint1:.init(x:-127,y:-146),controlPoint2:.init(x:-117,y:-144))
        face.line(to:.init(x:-54,y:-90))
        face.curve(to:.init(x:54,y:-90),controlPoint1:.init(x:-25,y:-98),controlPoint2:.init(x:24,y:-98))
        face.line(to:.init(x:101,y:-130))
        face.curve(to:.init(x:126,y:-117),controlPoint1:.init(x:117,y:-144),controlPoint2:.init(x:127,y:-146))
        face.line(to:.init(x:116,y:0))
        face.curve(to:.init(x:-116,y:0),controlPoint1:.init(x:130,y:130),controlPoint2:.init(x:-130,y:130))
        face.close();paint(face,ink)
        for d:N in [-1,1]{
            polygon([(d*110,-112),(d*106,-67),(d*74,-84)],melon)
            oval(d*44,-13,28,37,paper);oval(d*44+eyes,-10,13,23,ink);oval(d*44+eyes-4,-19,4,5,paper)
            for i:N in [-1,0,1]{
                line(d*86,31+i*10,d*148,31+i*24,ink,4)
                line(d*83,31+i*10,d*110,31+i*16,paper,2)
            }
        }
        polygon([(-12,23),(12,23),(0,36)],melon)
        for d:N in [-1,1]{
            let p=Path();p.move(to:.init(x:0,y:36));p.curve(to:.init(x:23*d,y:45),controlPoint1:.init(x:0,y:48),controlPoint2:.init(x:16*d,y:53));paint(p,nil,paper,3)
        }
        line(-13,-75,-17,-64,pale,2);line(0,-75,-4,-64,pale,2);line(13,-75,9,-64,pale,2)
    }
}
func diagram(_ name:String,_ bg:Col,_ draw:()->Void) throws {
    let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:1200,pixelsHigh:630,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    let ctx=NSGraphicsContext(bitmapImageRep:rep)!
    NSGraphicsContext.saveGraphicsState()
    ctx.cgContext.translateBy(x:0,y:630);ctx.cgContext.scaleBy(x:1,y:-1)
    NSGraphicsContext.current=NSGraphicsContext(cgContext:ctx.cgContext,flipped:true)
    box(0,0,1200,630,bg)
    // A restrained print texture, kept away from the calculation in the middle.
    for i in 0..<24{
        let d=N(i)*16
        line(0,330+d,300-d,630,ink.withAlphaComponent(0.12),1.75)
        line(900+d,0,1200,300-d,ink.withAlphaComponent(0.12),1.75)
    }
    draw();NSGraphicsContext.restoreGraphicsState()
    try rep.representation(using:.png,properties:[:])!.write(to:out.appendingPathComponent(name+".png"))
}
try diagram("store",peach){
    cat(600,214,1.17,-5,7)
    for (i,c) in [paper,forest].enumerated() {
        let x:N = i==0 ? 164:622
        let fg:Col = i==0 ? ink:paper
        panel(x,270,412,281,c)
        text("Claude",x+206,352,55,fg,"Georgia")
        text(i==0 ? "Pro":"Max",x+206,446,92,fg,"Georgia-Bold")
        let px = i==0 ? x+242 : x+163
        box(px-45,235,90,77,ink,35)
        for j:N in [-1,1]{line(px+j*13,290,px+j*13,307,pale,2)}
    }
    spark(250,174,49);spark(900,113,51);spark(1005,206,29,ink)
}
try diagram("guides",sage){
    // Cat, books and magnifier link the worked exercises to the storefront.
    cat(580,272,1.38,4,-5)
    for i in 0...2{
        let y=315+N(i)*78, x:N=[350,308,338][i],w:N=[490,544,563][i]
        let c=[rust,forest,ink][i]
        box(x,y,w,77,c,27,ink)
        box(x+45,y+12,w-46,53,paper,12,ink,3)
        line(x+70,y+31,x+w-35,y+31,warm,3);line(x+70,y+46,x+w-90,y+46,warm,3)
    }
    polygon([(653,338),(702,338),(702,461),(678,441),(653,461)],melon,ink,3)
    search(871,305,119);spark(260,157,48,forest);spark(317,226,28);spark(926,109,35)
}
try diagram("claude-compare-pdf",peach){
    for i in 0...1{
        let x:N=i==0 ? 143:662
        doc(x,77,394,465)
        text(i==0 ? "49 × $9":"50 × $9",x+188,216,62)
        text(i==0 ? "+ $30":"+ $0",x+188,306,65,i==0 ? rust:forest)
        line(x+47,367,x+347,367)
        text(i==0 ? "$471":"$450",x+190,446,85,i==0 ? ink:forest,"Georgia-Bold")
    }
    arrow(563,308,72)
}
try diagram("claude-meeting-notes",fog){
    for i in 0...1{
        let x:N = i==0 ? 155:702
        panel(x,142,334,330)
        box(x+3,145,328,95,i==0 ? rust:forest,17)
        for d:N in [-78,78]{box(x+157+d,113,20,62,paper,10,ink)}
        text(i==0 ? "14":"15",x+167,356,148,ink,"Georgia")
        if i==0 {line(x+60,405,x+274,301,rust,12)}else{ok(x+291,444,58)}
        text(i==0 ? "10:04":"10:11",x+167,548,53)
    }
    arrow(535,310,118)
}
try diagram("claude-excel-ads",sage){
    panel(142,78,902,464)
    text("CTR",576,162,63);text("CPA",878,162,63)
    line(183,225,997,225);line(183,372,997,372,dim,3)
    for i in 0...1{
        let y=298+N(i)*151, c=i==0 ? forest:rust
        text(i==0 ? "A":"B",226,y,63,c,"Georgia-Bold")
        box(310,y-21,76+152*N(i),42,c,7)
        text(i==0 ? "2%":"6%",615,y,61,c)
        text("$10",878,y,70)
    }
}
try diagram("claude-md",warm){
    panel(142,84,906,450,ink)
    for i in 0...2{oval(191+N(i)*41,128,11,11,[melon,gold,sage][i])}
    text("CLAUDE.md",600,157,55,paper,"Menlo")
    line(195,215,1002,215,dim,3)
    text("2 − 4",375,303,79,paper,"Menlo")
    text("−2",829,303,79,melon,"Menlo")
    line(746,331,910,277,melon,6)
    text("max(0, 2 − 4)",464,442,56,paper,"Menlo")
    text("0",829,440,79,sage,"Menlo")
    ok(961,434,37)
}
try diagram("claude-usage-limits",peach){
    oval(344,312,202,202,paper,ink,7)
    for i in 0..<12{
        let a=Double(i)*Double.pi/6
        line(344+157*cos(a),312+157*sin(a),344+178*cos(a),312+178*sin(a))
    }
    line(344,312,344,185,ink,16);line(344,312,446,357,rust,15);oval(344,312,18,18,ink)
    line(614,83,614,548,dim,3)
    for i in (0...2).reversed(){
        let x:N=710+N(i)*44,y:N=161-N(i)*32
        doc(x,y,244,357,[paper,melon,sage][i])
        bars(x+34,y+107,171,ink);bars(x+34,y+212,152,rust)
    }
}
try diagram("claude-projects",sage){
    panel(130,100,430,418)
    for j in 0...2{let y=172+N(j)*59;ok(208,y,21);line(259,y,490,y,ink,9)}
    text("120",343,410,111,ink,"Georgia-Bold")
    panel(629,100,430,418,forest)
    for j in 0...2 {portrait(745+N(j)*98,225,33,j==1 ? melon:paper)}
    text("86",843,410,111,paper,"Georgia-Bold")
}
try diagram("claude-csv-duplicates",fog){
    panel(139,91,525,437)
    for (i,id) in ["A01","A03","A01"].enumerated(){
        let y=175+N(i)*137
        text(id,293,y,62,i==2 ? rust:ink,"Menlo")
        text("$24",521,y,62,i==2 ? rust:ink,"Menlo")
        if i<2{line(183,y+67,623,y+67,dim,3)}
    }
    line(205,470,591,418,rust,8)
    arrow(706,312,88)
    text("$48",965,311,97,forest,"Georgia-Bold")
}
try diagram("claude-code-first-project",gold){
    for j in 0...2{
        let x=159+N(j)*124
        book(x,160,103,288,[forest,rust,ink][j],j==0)
    }
    line(106,463,557,463,ink,13); arrow(588,324,113)
    book(864,162,105,288,forest,true);line(788,463,1048,463,ink,13)
    search(901,263,154)
}
try diagram("claude-login-support",sage){
    panel(225,85,470,445)
    line(230,151,691,151,ink,5)
    for i in 0...2 {oval(269+N(i)*35,118,9,9,[rust,gold,forest][i])}
    envelope(298,238,319,peach)
    arrow(739,316,106)
    box(891,266,145,139,forest,21,ink)
    let p=Path();p.move(to:.init(x:916,y:265));p.curve(to:.init(x:1015,y:215),controlPoint1:.init(x:904,y:128),controlPoint2:.init(x:1015,y:170));paint(p,nil,ink,16)
    oval(962,324,17,17,paper);line(962,334,962,361,paper,14)
}
try diagram("claude-plans",fog){
    // Week-based allowances in the worked example. One notch is the Pro baseline.
    panel(123,64,938,486)
    for (i,name) in ["Pro","Max","Ultra"].enumerated(){
        let y=171+N(i)*137,k=[1,5,10][i]
        text(name,271,y,60,ink,"Georgia")
        for j in 0..<k{box(424+N(j)*45,y-40,34,80,[forest,rust,ink][i],6)}
        text(String(k)+"×",947,y,61)
    }
}
try diagram("claude-team-seats",warm){
    for i in 0...4{
        let x=222+N(i)*189
        oval(x,223,80,80,i==4 ? rust:forest)
        portrait(x,219,37,paper)
    }
    line(144,346,871,346,forest,6);line(899,346,1058,346,rust,6)
    text("4 Standard",500,433,66,forest);text("1 Premium",957,431,50,rust)
}
try diagram("claude-identity",fog){
    put(507,307,1,-7){
        panel(-294,-185,588,370)
        box(-240,-83,193,201,sage,18)
        portrait(-144,12,57)
        bars(9,-87,212,ink);bars(9,43,173,dim)
    }
    polygon([(865,227),(1009,284),(1001,418),(961,490),(865,549),(769,490),(729,418),(721,284)],forest,ink)
    line(786,370,846,426,paper,19);line(846,426,952,313,paper,19)
    spark(919,121,58);spark(1037,217,27,ink)
}
try diagram("material-tables",peach){
    doc(220,88,382,451);text("PDF",385,206,67,ink,"Georgia-Bold")
    for j in 0...3{let d=N(j)*93;line(271+d,294,271+d,466);line(271,294+d*0.615,550,294+d*0.615)}
    panel(676,131,297,368,forest);box(714,165,221,81,paper,9)
    for i in 0...2{for j in 0...2{box(714+N(i)*78,275+N(j)*64,62,47,(i==2 && j==2) ? melon:paper,9)}}
}
try diagram("material-code",sage){
    doc(194,74,366,461);text("PDF",353,192,60,ink,"Georgia-Bold");bars(251,286,221,ink);line(248,412,426,412,rust,10)
    panel(646,136,380,338,ink)
    for i in 0...2{oval(696+N(i)*34,180,9,9,[melon,gold,sage][i])}
    text("</>",837,316,115,paper,"Menlo");ok(978,457,66)
}
try diagram("material-support",warm){
    for i in (0...2).reversed(){
        let x:N=277+N(i)*105, y:N=212-N(i)*55
        envelope(x,y,452,[paper,melon,sage][i])
    }
    box(639,362,269,126,rust,19,ink)
    text("PDF",773,425,65,paper,"Georgia-Bold")
}
