// Generate optional letter badges in a separate directory.
import AppKit
import Foundation
let output = URL(filePath: CommandLine.arguments[1])
// Do not accidentally overwrite the packaged icons when generating alternate badges.
precondition(!FileManager.default.fileExists(atPath: output.path), "Choose a new output directory")
try FileManager.default.createDirectory(at: output, withIntermediateDirectories:true)
for (name, text, hex) in [("codex","CX",0x257de0),("claude","CL",0xf47230),("cursor","CU",0x00b894)] {
    let rep = NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:128,pixelsHigh:128,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep:rep)
    NSColor(srgbRed:CGFloat(hex>>16)/255,green:CGFloat(hex>>8&255)/255,blue:CGFloat(hex&255)/255,alpha:1).setFill()
    NSBezierPath(roundedRect:NSRect(x:0,y:0,width:128,height:128),xRadius:28,yRadius:28).fill()
    let value = NSAttributedString(string:text,attributes:[.font:NSFont.boldSystemFont(ofSize:46),.foregroundColor:NSColor.white])
    value.draw(at:NSPoint(x:(128-value.size().width)/2,y:(128-value.size().height)/2))
    NSGraphicsContext.restoreGraphicsState()
    try rep.representation(using:.png,properties:[:])!.write(to:output.appending(path:name+".png"))
}
